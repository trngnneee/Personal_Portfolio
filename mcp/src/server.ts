import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PortfolioApi } from "./api-client.js";
import { registerContentTools } from "./tools/content.js";
import { registerMediaTools } from "./tools/media.js";
import { registerSiteTools } from "./tools/site.js";

const INSTRUCTIONS = `Edits the trngnneee portfolio (https://trngnneee.io.vn) through its admin API, as the site owner.

- Layout = 9 fixed sections (list_sections). Each can be enabled/disabled (except hero), renamed (navLabel, heading, subheading) and reordered. Visual design is code and cannot be changed here.
- Content = the profile plus collections (list_content / get_content / create_* / update_* / delete_content / reorder_content).
- Markdown fields: profile bio, project/experience description, blog content.
- Images and PDFs are media ids (list_media). New files are uploaded in the admin's Media page.
- Hide rather than delete: published:false, visible:false (social links), status draft (blog). Ask the user before deleting anything.
- Read before writing: get the current item, then send only the fields that change.
- The public site caches content: changes can take a few minutes to show.
- Contact messages are intentionally not exposed.`;

/** A fresh server per HTTP request (stateless), bound to the caller's API key. */
export function createMcpServer(api: PortfolioApi): McpServer {
  const server = new McpServer(
    { name: "portfolio-mcp", title: "trngnneee portfolio", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );
  registerSiteTools(server, api);
  registerContentTools(server, api);
  registerMediaTools(server, api);
  return server;
}
