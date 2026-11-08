import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  LOCKED_SECTIONS,
  profileSchema,
  SECTION_KEYS,
  SECTION_ROUTES,
  sectionPatchSchema,
  sectionReorderSchema,
} from "@portfolio/shared";
import { z } from "zod";
import { PortfolioApiError, type PortfolioApi } from "../api-client.js";
import {
  CACHE_NOTE,
  fail,
  isEmptyPatch,
  MEDIA_NOTE,
  pick,
  READ,
  REORDER,
  run,
  UPDATE,
} from "./helpers.js";

interface Dashboard {
  counts: Record<string, number>;
  disabledSections: string[];
  drafts: unknown[];
  latestMessages?: unknown;
  messagesPerDay?: unknown;
}

const PROFILE_KEYS = Object.keys(profileSchema.shape);
const routes = SECTION_KEYS.map((k) => `${k} → ${SECTION_ROUTES[k]}`).join(", ");

export function registerSiteTools(server: McpServer, api: PortfolioApi): void {
  server.registerTool(
    "get_overview",
    {
      title: "Site overview",
      description:
        "Item counts per content type, disabled sections and blog drafts. Contact messages are deliberately not available through this server.",
      annotations: READ,
    },
    () =>
      run(async () => {
        // Messages are written by anonymous visitors: keep their text out of the model's context.
        const {
          latestMessages: _m,
          messagesPerDay: _d,
          ...rest
        } = await api.get<Dashboard>("/dashboard");
        return rest;
      }),
  );

  server.registerTool(
    "list_sections",
    {
      title: "List site sections (layout)",
      description:
        `The site's layout: 9 fixed sections in display order, each with enabled, navLabel, heading, subheading. Routes: ${routes}. ` +
        "Nav items follow section order; /about shows about, experience and achievements together.",
      annotations: READ,
    },
    () => run(() => api.get("/sections")),
  );

  server.registerTool(
    "update_section",
    {
      title: "Update a section",
      description:
        `Turn a section on/off or rename it. Only passed fields change. ${LOCKED_SECTIONS.join(", ")} cannot be disabled. ` +
        `A disabled section hides its page, nav item and data. ${CACHE_NOTE}`,
      inputSchema: sectionPatchSchema.extend({ key: z.enum(SECTION_KEYS) }),
      annotations: UPDATE,
    },
    ({ key, ...patch }) =>
      isEmptyPatch(patch)
        ? fail("Nothing to update: pass at least one field.")
        : run(() => api.patch(`/sections/${key}`, patch)),
  );

  server.registerTool(
    "reorder_sections",
    {
      title: "Reorder sections",
      description: `Set the display order. keys must list all ${SECTION_KEYS.length} section keys exactly once. ${CACHE_NOTE}`,
      inputSchema: sectionReorderSchema,
      annotations: REORDER,
    },
    (input) => run(() => api.patch("/sections/reorder", input)),
  );

  server.registerTool(
    "get_profile",
    {
      title: "Get profile",
      description:
        "The singleton profile: name, handle, headline, typewriter lines, bio (Markdown), contact info, avatar and CV.",
      annotations: READ,
    },
    () => run(() => api.get("/profile")),
  );

  server.registerTool(
    "update_profile",
    {
      title: "Update profile",
      description:
        "Change profile fields. Only passed fields change; the rest are kept. bio is Markdown. " +
        `avatarMediaId must be an image, cvMediaId a PDF. ${MEDIA_NOTE} ${CACHE_NOTE}`,
      inputSchema: profileSchema.partial(),
      annotations: UPDATE,
    },
    (patch) =>
      run(async () => {
        if (isEmptyPatch(patch))
          throw new PortfolioApiError(
            400,
            "empty_patch",
            "Nothing to update: pass at least one field.",
          );
        // The API replaces the whole profile (PUT): merge onto the current one.
        let current: Record<string, unknown> = {};
        try {
          current = pick(await api.get<Record<string, unknown>>("/profile"), PROFILE_KEYS);
        } catch (err) {
          if (!(err instanceof PortfolioApiError && err.status === 404)) throw err;
        }
        const merged = profileSchema.safeParse({ ...current, ...patch });
        if (!merged.success) {
          throw new PortfolioApiError(
            400,
            "validation_error",
            Object.keys(current).length
              ? "Invalid profile fields"
              : "No profile exists yet: pass every required field",
            merged.error.issues,
          );
        }
        return api.put("/profile", merged.data);
      }),
  );
}
