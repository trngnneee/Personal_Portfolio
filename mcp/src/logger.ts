import { pino } from "pino";

export const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : (process.env.LOG_LEVEL ?? "info"),
  // The bearer token is a live API key. Request bodies are never logged.
  redact: { paths: ["req.headers.authorization"], censor: "[redacted]" },
});
