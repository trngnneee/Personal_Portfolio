import { createHash, randomBytes } from "node:crypto";
import { API_KEY_PREFIX } from "@portfolio/shared";

/** Characters kept in clear (after the prefix) so the admin can tell keys apart. */
const VISIBLE_CHARS = 8;

export function generateApiKey(): { token: string; prefix: string; hash: string } {
  const token = `${API_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
  return {
    token,
    prefix: token.slice(0, API_KEY_PREFIX.length + VISIBLE_CHARS),
    hash: hashApiKey(token),
  };
}

/**
 * Plain SHA-256: the key is 256 random bits, so there is nothing to brute-force and no need
 * for a salt or a slow hash (argon2 here would add ~50 ms to every MCP request).
 */
export function hashApiKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
