import { eq } from "drizzle-orm";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { apiKeys } from "../src/db/schema.js";
import { hashApiKey } from "../src/lib/api-key.js";
import { setAdminPassword } from "../src/modules/auth/service.js";
import { ADMIN_EMAIL, ADMIN_PASSWORD, login, useTestApp, type TestApp } from "./helpers.js";

const getT = useTestApp();
const DAY = 24 * 60 * 60 * 1000;

describe("API keys", () => {
  let t: TestApp;
  // login() resets the admin password, which revokes every key: always log in BEFORE minting.
  let session: string;

  beforeEach(async () => {
    t = getT();
    session = await login(t);
  });

  const admin = (token: string) => ({
    get: (path: string) =>
      request(t.app).get(`/api/v1/admin${path}`).set("Authorization", `Bearer ${token}`),
    post: (path: string, body: object = {}) =>
      request(t.app)
        .post(`/api/v1/admin${path}`)
        .set("Authorization", `Bearer ${token}`)
        .send(body),
    del: (path: string) =>
      request(t.app).delete(`/api/v1/admin${path}`).set("Authorization", `Bearer ${token}`),
  });

  const mint = async (body: object = { name: "mcp", expiresInDays: 30 }) => {
    const res = await admin(session).post("/api-keys", body);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as { key: { id: number; prefix: string; expiresAt: string }; token: string };
  };

  it("creates a key shown once, stores only its hash, and lists it without the secret", async () => {
    const before = Date.now();
    const res = await admin(session).post("/api-keys", { name: "mcp", expiresInDays: 7 });
    expect(res.status).toBe(201);
    expect(res.headers["cache-control"]).toBe("no-store");
    const { key, token } = res.body;
    expect(token).toMatch(/^tng_[A-Za-z0-9_-]{43}$/);
    expect(key.prefix).toBe(token.slice(0, 12));
    const ttl = Date.parse(key.expiresAt) - before;
    expect(ttl).toBeGreaterThan(7 * DAY - 60_000);
    expect(ttl).toBeLessThan(7 * DAY + 60_000);

    const [row] = await t.ctx.db.select().from(apiKeys).where(eq(apiKeys.id, key.id));
    expect(row!.keyHash).toBe(hashApiKey(token));
    expect(JSON.stringify(row)).not.toContain(token.slice(4));

    const list = await admin(session).get("/api-keys");
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain(token.slice(4));
    expect(list.body.items[0]).not.toHaveProperty("keyHash");
  });

  it("accepts a custom expiry date up to one year, never none or beyond", async () => {
    const in200Days = new Date(Date.now() + 200 * DAY).toISOString();
    const { key } = await mint({ name: "custom", expiresAt: in200Days });
    expect(key.expiresAt).toBe(in200Days);

    const bad = [
      { name: "never" },
      { name: "both", expiresInDays: 7, expiresAt: in200Days },
      { name: "odd preset", expiresInDays: 45 },
      { name: "past", expiresAt: new Date(Date.now() - DAY).toISOString() },
      { name: "too far", expiresAt: new Date(Date.now() + 400 * DAY).toISOString() },
      { name: "", expiresInDays: 7 },
    ];
    for (const body of bad) {
      const res = await admin(session).post("/api-keys", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it("authenticates content routes, reads and writes, and records last use", async () => {
    const { key, token } = await mint();
    await admin(token).get("/projects").expect(200);
    const created = await admin(token).post("/skills", { name: "Go", category: "languages" });
    expect(created.status).toBe(201);
    await admin(token).get("/dashboard").expect(200);

    const [row] = await t.ctx.db.select().from(apiKeys).where(eq(apiKeys.id, key.id));
    expect(row!.lastUsedAt).toBeInstanceOf(Date);
  });

  it("can never reach credential routes", async () => {
    const { key, token } = await mint();
    const k = admin(token);
    const attempts = {
      "GET /api-keys": k.get("/api-keys"),
      "POST /api-keys": k.post("/api-keys", { name: "escalate", expiresInDays: 365 }),
      "DELETE /api-keys/:id": k.del(`/api-keys/${key.id}`),
      "GET /auth/me": k.get("/auth/me"),
      "POST /auth/logout-all": k.post("/auth/logout-all"),
      "POST /auth/change-password": k.post("/auth/change-password", {
        currentPassword: "x",
        newPassword: "y".repeat(20),
      }),
    };
    for (const [name, pending] of Object.entries(attempts)) {
      expect((await pending).status, name).toBe(403);
    }
    const rows = await t.ctx.db.select().from(apiKeys);
    expect(rows).toHaveLength(1);
  });

  it("rejects expired, revoked, unknown and malformed keys with 401", async () => {
    const expired = await mint();
    await t.ctx.db
      .update(apiKeys)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(apiKeys.id, expired.key.id));

    const revoked = await mint();
    await admin(session).del(`/api-keys/${revoked.key.id}`).expect(204);
    await admin(session).del(`/api-keys/${revoked.key.id}`).expect(204); // idempotent

    const tokens = [
      expired.token,
      revoked.token,
      `tng_${"A".repeat(43)}`,
      "tng_short",
      `tng_${"A".repeat(42)}'`,
      `tng_${"A".repeat(4000)}`,
    ];
    for (const token of tokens) {
      const res = await admin(token).get("/projects");
      expect(res.status, token.slice(0, 20)).toBe(401);
    }
  });

  it("revokes every key when the password changes (route and CLI reset)", async () => {
    const a = await mint();
    const res = await admin(session).post("/auth/change-password", {
      currentPassword: ADMIN_PASSWORD,
      newPassword: "another-long-password",
    });
    expect(res.status).toBe(204);
    await admin(a.token).get("/projects").expect(401);

    session = await login(t); // CLI-style reset back to ADMIN_PASSWORD
    const b = await mint();
    await admin(b.token).get("/projects").expect(200);
    await setAdminPassword(t.ctx.db, ADMIN_EMAIL, ADMIN_PASSWORD);
    await admin(b.token).get("/projects").expect(401);
  });

  it("returns 404 when revoking an unknown key", async () => {
    await admin(session).del("/api-keys/999").expect(404);
  });
});
