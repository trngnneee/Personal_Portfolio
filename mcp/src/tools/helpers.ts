import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { PortfolioApiError } from "../api-client.js";

export const idSchema = z.number().int().positive();

/** Every tool talks to the same closed system (the portfolio API), never the open web. */
const base = { openWorldHint: false } as const;
export const READ: ToolAnnotations = { ...base, readOnlyHint: true };
export const CREATE: ToolAnnotations = {
  ...base,
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
};
/** Overwrites fields; replacing a media id can delete the old file from Cloudinary. */
export const UPDATE: ToolAnnotations = {
  ...base,
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
};
export const REORDER: ToolAnnotations = {
  ...base,
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
};
export const DELETE: ToolAnnotations = {
  ...base,
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
};

export const MEDIA_NOTE =
  "Media fields take ids from list_media (upload new files in the admin's Media page first). " +
  "Replacing or clearing a media id deletes the old file from Cloudinary if nothing else uses it.";

export const CACHE_NOTE =
  "The public site caches content, so changes can take a few minutes to appear.";

const text = (value: unknown): CallToolResult => ({
  content: [{ type: "text", text: value === undefined ? "OK" : JSON.stringify(value, null, 2) }],
});

export const fail = (message: string, details?: unknown): CallToolResult => ({
  isError: true,
  content: [
    {
      type: "text",
      text: details === undefined ? message : `${message}\n${JSON.stringify(details, null, 2)}`,
    },
  ],
});

/** Runs an API call and turns API errors into tool errors the model can read and act on. */
export async function run(fn: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return text(await fn());
  } catch (err) {
    if (err instanceof PortfolioApiError) {
      return fail(`portfolio-api ${err.status} ${err.code}: ${err.message}`, err.details);
    }
    throw err;
  }
}

export function pick<T extends object>(obj: T, keys: readonly string[]): Partial<T> {
  return Object.fromEntries(
    keys.filter((k) => k in obj).map((k) => [k, (obj as Record<string, unknown>)[k]]),
  ) as Partial<T>;
}

export const isEmptyPatch = (patch: object) => Object.values(patch).every((v) => v === undefined);
