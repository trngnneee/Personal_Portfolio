import { API_KEY_PREFIX } from "@portfolio/shared";
import type { RequestHandler } from "express";
import type { AppContext } from "../context.js";
import { verifyApiKey } from "../modules/api-keys/service.js";
import { getAccount } from "../modules/auth/service.js";
import { forbidden, unauthorized } from "./error.js";

/** How the current admin request authenticated. */
export type AdminAuth = { kind: "session" } | { kind: "api_key"; keyId: number };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      auth?: AdminAuth;
    }
  }
}

/**
 * Accepts either a password-session JWT (signature + expiry + token_version) or a personal
 * API key (`tng_…`, not revoked, not expired). Mounted once on the admin router.
 */
export function requireAuth({ db, jwt }: AppContext): RequestHandler {
  return async (req, res, next) => {
    const [scheme, token] = (req.get("authorization") ?? "").split(" ");
    if (scheme !== "Bearer" || !token) throw unauthorized();

    if (token.startsWith(API_KEY_PREFIX)) {
      const key = await verifyApiKey(db, token);
      if (!key) throw unauthorized("Invalid, expired or revoked API key");
      res.locals.auth = { kind: "api_key", keyId: key.id };
      next();
      return;
    }

    const claims = await jwt.verify(token);
    if (!claims) throw unauthorized();

    const account = await getAccount(db);
    if (!account || account.tokenVersion !== claims.tv) throw unauthorized();

    res.locals.auth = { kind: "session" };
    next();
  };
}

/**
 * Credential routes (password, sessions, API keys) need a password login. Otherwise a leaked
 * API key could mint a longer-lived key or change the password and lock the owner out.
 */
export const requireSession: RequestHandler = (_req, res, next) => {
  if (res.locals.auth?.kind !== "session") {
    throw forbidden("This route requires signing in with the admin password");
  }
  next();
};
