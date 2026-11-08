import type { AdminApiKey } from "@portfolio/shared";
import type { StatusVariant } from "@/components/common/StatusLabel";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Keys expiring within this window get a warning (list + dashboard). */
export const EXPIRY_WARNING_DAYS = 7;

export type ApiKeyStatus = "active" | "expiringSoon" | "expired" | "revoked";

export function apiKeyStatus(key: AdminApiKey, now = Date.now()): ApiKeyStatus {
  if (key.revokedAt) return "revoked";
  const left = Date.parse(key.expiresAt) - now;
  if (left <= 0) return "expired";
  return left <= EXPIRY_WARNING_DAYS * DAY_MS ? "expiringSoon" : "active";
}

export const apiKeyVariant: Record<ApiKeyStatus, StatusVariant> = {
  active: "success",
  expiringSoon: "warning",
  expired: "error",
  revoked: "neutral",
};

/** "YYYY-MM-DD" in local time, `days` from today. */
export function localDate(days: number, from = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A picked date means "valid through that day": 23:59:59 local time, as ISO. */
export function endOfLocalDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 23, 59, 59).toISOString();
}
