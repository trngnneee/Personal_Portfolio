import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { mediaListQuerySchema, mediaPatchSchema } from "@portfolio/shared";
import type { PortfolioApi } from "../api-client.js";
import { idSchema, READ, run, UPDATE } from "./helpers.js";

export function registerMediaTools(server: McpServer, api: PortfolioApi): void {
  server.registerTool(
    "list_media",
    {
      title: "List media",
      description:
        "Uploaded images and PDFs, newest first, 24 per page: id, url, alt, folder, usageCount. " +
        "q searches alt text and URL. Uploading is done in the admin's Media page, not here.",
      inputSchema: mediaListQuerySchema,
      annotations: READ,
    },
    ({ page, q, folder }) => {
      const query = new URLSearchParams();
      if (page) query.set("page", String(page));
      if (q) query.set("q", q);
      if (folder) query.set("folder", folder);
      const qs = query.toString();
      return run(() => api.get(`/media${qs ? `?${qs}` : ""}`));
    },
  );

  server.registerTool(
    "update_media_alt",
    {
      title: "Set media alt text",
      description: "Set the alt text (accessibility / SEO description) of an image.",
      inputSchema: mediaPatchSchema.extend({ id: idSchema }),
      annotations: UPDATE,
    },
    ({ id, alt }) => run(() => api.patch(`/media/${id}`, { alt })),
  );
}
