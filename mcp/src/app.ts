import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { API_KEY_PATTERN } from "@portfolio/shared";
import express, { type Express, type RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { pinoHttp } from "pino-http";
import { createApiClient } from "./api-client.js";
import type { Env } from "./env.js";
import { logger } from "./logger.js";
import { createMcpServer } from "./server.js";

const rpcError = (code: number, message: string) => ({
  jsonrpc: "2.0",
  error: { code, message },
  id: null,
});

/**
 * Only checks that a well-formed key is present. Whether it is valid, expired or revoked is
 * decided by portfolio-api on every tool call: this service stores no keys and no secrets.
 */
const requireBearer: RequestHandler = (req, res, next) => {
  const [scheme, token] = (req.get("authorization") ?? "").split(" ");
  if (scheme !== "Bearer" || !token || !API_KEY_PATTERN.test(token)) {
    res
      .status(401)
      .set("WWW-Authenticate", 'Bearer realm="portfolio-mcp"')
      .json(rpcError(-32001, "Missing or malformed API key: send Authorization: Bearer tng_…"));
    return;
  }
  res.locals.token = token;
  next();
};

const isInitialize = (body: unknown) =>
  (Array.isArray(body) ? body : [body]).some(
    (m) =>
      typeof m === "object" && m !== null && (m as { method?: unknown }).method === "initialize",
  );

export interface AppOptions {
  /** Injected in tests. */
  fetch?: typeof fetch;
}

export function createApp(env: Env, { fetch }: AppOptions = {}): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  if (env.NODE_ENV !== "test") {
    app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/healthz" } }));
  }

  // Also the keep-alive target: answers without touching portfolio-api.
  app.get("/healthz", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ ok: true });
  });

  const clientIp = (req: express.Request) =>
    (env.CLIENT_IP_HEADER && req.get(env.CLIENT_IP_HEADER)?.split(",")[0]?.trim()) || req.ip || "";
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(clientIp(req)),
    handler: (_req, res) => {
      res.status(429).json(rpcError(-32000, "Too many requests, try again later"));
    },
  });

  app.post("/mcp", limiter, requireBearer, express.json({ limit: "2mb" }), async (req, res) => {
    const api = createApiClient({
      baseUrl: env.PORTFOLIO_API_URL,
      token: res.locals.token as string,
      timeoutMs: env.API_TIMEOUT_MS,
      fetch,
    });
    // Clients initialize when they start: wake a sleeping API before the first tool call.
    if (isInitialize(req.body)) api.warmUp();

    // Stateless: a new server + transport per request, so any instance (or a restart) can serve it.
    const server = createMcpServer(api);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      logger.error({ err }, "MCP request failed");
      if (!res.headersSent) res.status(500).json(rpcError(-32603, "Internal server error"));
    }
  });

  // No sessions, so no server-initiated stream (GET) and nothing to end (DELETE).
  app.all("/mcp", (_req, res) => {
    res.status(405).set("Allow", "POST").json(rpcError(-32000, "Method not allowed: use POST"));
  });

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "not_found", message: "Route not found" } });
  });
  const onError: express.ErrorRequestHandler = (err, _req, res, _next) => {
    const status = typeof err?.status === "number" && err.status < 500 ? err.status : 500;
    if (status === 500) logger.error({ err }, "Unhandled error");
    res
      .status(status)
      .json(
        rpcError(
          status === 500 ? -32603 : -32700,
          status === 500 ? "Internal server error" : "Bad request",
        ),
      );
  };
  app.use(onError);
  return app;
}
