import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Db } from "./client.js";

// Literal `new URL(…, import.meta.url)` paths (not a computed walk) so Vercel's file tracer
// bundles backend/drizzle into the function.
const MIGRATIONS_DIRS = [
  new URL("../../drizzle", import.meta.url), // src/db (tsx)
  new URL("../../../drizzle", import.meta.url), // dist/src/db (build)
];

function findMigrationsDir(): string {
  for (const url of MIGRATIONS_DIRS) {
    const dir = fileURLToPath(url);
    if (existsSync(join(dir, "meta", "_journal.json"))) return dir;
  }
  throw new Error("drizzle/ migrations folder not found");
}

export async function runMigrations(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: findMigrationsDir() });
}
