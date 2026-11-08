import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4100),
  // Public URL of portfolio-api. Free Render instances can't receive private-network traffic.
  PORTFOLIO_API_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:4000"),
  // Generous: a free-plan API takes ~1 min to wake up.
  API_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(300_000).default(90_000),
  // Header holding the real client IP (Render: cf-connecting-ip). Empty → req.ip. Keys the rate limit.
  CLIENT_IP_HEADER: z.string().trim().toLowerCase().default(""),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment:\n${issues}`);
  }
  return parsed.data;
}
