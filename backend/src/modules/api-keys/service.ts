import {
  API_KEY_MAX_LIFETIME_MS,
  API_KEY_PATTERN,
  type AdminApiKey,
  type ApiKeyCreateInput,
  type CreatedApiKey,
} from "@portfolio/shared";
import { and, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import type { Executor } from "../../db/client.js";
import { apiKeys } from "../../db/schema.js";
import { generateApiKey, hashApiKey } from "../../lib/api-key.js";
import { badRequest, notFound } from "../../middleware/error.js";

export type ApiKeyRow = typeof apiKeys.$inferSelect;

const DAY_MS = 24 * 60 * 60 * 1000;

export const apiKeyDto = (row: ApiKeyRow): AdminApiKey => ({
  id: row.id,
  name: row.name,
  prefix: row.prefix,
  createdAt: row.createdAt.toISOString(),
  expiresAt: row.expiresAt.toISOString(),
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  revokedAt: row.revokedAt?.toISOString() ?? null,
});

/** Preset → now + N days. Custom date → must be in the future and at most a year away. */
export function resolveExpiry(input: ApiKeyCreateInput, now = new Date()): Date {
  if (input.expiresInDays !== undefined) {
    return new Date(now.getTime() + input.expiresInDays * DAY_MS);
  }
  const at = new Date(input.expiresAt!);
  if (at.getTime() <= now.getTime()) throw badRequest("expiresAt must be in the future");
  if (at.getTime() > now.getTime() + API_KEY_MAX_LIFETIME_MS) {
    throw badRequest("An API key can be valid for at most one year");
  }
  return at;
}

export async function createApiKey(
  db: Executor,
  input: ApiKeyCreateInput,
  now = new Date(),
): Promise<CreatedApiKey> {
  const expiresAt = resolveExpiry(input, now);
  const { token, prefix, hash } = generateApiKey();
  const [row] = await db
    .insert(apiKeys)
    .values({ name: input.name, prefix, keyHash: hash, expiresAt })
    .returning();
  return { key: apiKeyDto(row!), token };
}

export async function listApiKeys(db: Executor): Promise<AdminApiKey[]> {
  const rows = await db.select().from(apiKeys).orderBy(desc(apiKeys.id));
  return rows.map(apiKeyDto);
}

/** Idempotent: revoking an already revoked key is a no-op. */
export async function revokeApiKey(db: Executor, id: number): Promise<void> {
  const [row] = await db.select({ id: apiKeys.id }).from(apiKeys).where(eq(apiKeys.id, id));
  if (!row) throw notFound();
  await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), isNull(apiKeys.revokedAt)));
}

/** Password change / reset: whoever had the old password may have minted keys. */
export async function revokeAllApiKeys(db: Executor): Promise<void> {
  await db.update(apiKeys).set({ revokedAt: new Date() }).where(isNull(apiKeys.revokedAt));
}

/** The active key matching a presented token, or null. Bumps last_used_at at most once a minute. */
export async function verifyApiKey(db: Executor, token: string): Promise<ApiKeyRow | null> {
  if (!API_KEY_PATTERN.test(token)) return null;
  const [row] = await db
    .select()
    .from(apiKeys)
    .where(
      and(
        eq(apiKeys.keyHash, hashApiKey(token)),
        isNull(apiKeys.revokedAt),
        gt(apiKeys.expiresAt, new Date()),
      ),
    );
  if (!row) return null;
  await db
    .update(apiKeys)
    .set({ lastUsedAt: sql`now()` })
    .where(
      and(
        eq(apiKeys.id, row.id),
        or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, sql`now() - interval '1 minute'`)),
      ),
    );
  return row;
}
