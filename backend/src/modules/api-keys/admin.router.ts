import { apiKeyCreateSchema } from "@portfolio/shared";
import type { Router } from "express";
import type { AppContext } from "../../context.js";
import { parseBody, parseId } from "../../middleware/validate.js";
import { createApiKey, listApiKeys, revokeApiKey } from "./service.js";

/** Session-only (see SESSION_ONLY_PATHS): an API key can never mint or revoke keys. */
export function registerApiKeys({ db }: AppContext, router: Router): void {
  router.get("/api-keys", async (_req, res) => {
    res.json({ items: await listApiKeys(db) });
  });

  router.post("/api-keys", async (req, res) => {
    const created = await createApiKey(db, parseBody(apiKeyCreateSchema, req));
    // The only response that ever carries the secret.
    res.set("Cache-Control", "no-store");
    res.status(201).json(created);
  });

  router.delete("/api-keys/:id", async (req, res) => {
    await revokeApiKey(db, parseId(req));
    res.status(204).end();
  });
}
