import { z } from "zod";

/** Every API key starts with this. requireAuth routes on it, and secret scanners can match it. */
export const API_KEY_PREFIX = "tng_";

/** Prefix + 32 random bytes in base64url (43 chars). */
export const API_KEY_PATTERN = /^tng_[A-Za-z0-9_-]{43}$/;

/** Preset lifetimes offered by the admin. Keys always expire: there is no "never". */
export const API_KEY_TTL_DAYS = [7, 30, 90, 180, 365] as const;
export type ApiKeyTtlDays = (typeof API_KEY_TTL_DAYS)[number];

/** Longest allowed lifetime: one year, plus a day of slack for end-of-day custom dates. */
export const API_KEY_MAX_LIFETIME_MS = 366 * 24 * 60 * 60 * 1000;

/** A preset (`expiresInDays`) or a custom date (`expiresAt`, ISO), never both. */
export const apiKeyCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    expiresInDays: z.literal(API_KEY_TTL_DAYS).optional(),
    expiresAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine((v) => (v.expiresInDays === undefined) !== (v.expiresAt === undefined), {
    message: "Provide exactly one of expiresInDays or expiresAt",
    path: ["expiresInDays"],
  });
export type ApiKeyCreateInput = z.infer<typeof apiKeyCreateSchema>;

/** Admin view of a key. The secret itself is returned once, on creation only. */
export interface AdminApiKey {
  id: number;
  name: string;
  /** First characters of the key, for recognising it (e.g. "tng_Ab12Cd34"). */
  prefix: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface CreatedApiKey {
  key: AdminApiKey;
  /** Full secret. Shown once; only its SHA-256 is stored. */
  token: string;
}
