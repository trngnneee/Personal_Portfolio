import { createApp } from "./app.js";
import { loadEnv } from "./env.js";
import { logger } from "./logger.js";

try {
  const env = loadEnv();
  const server = createApp(env).listen(env.PORT, () => {
    logger.info({ api: env.PORTFOLIO_API_URL }, `MCP server listening on :${env.PORT}/mcp`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
} catch (err) {
  console.error(
    `\nMCP server failed to start:\n  ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
}
