import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  achievementSchema,
  activitySchema,
  blogPostSchema,
  experienceSchema,
  projectSchema,
  reorderSchema,
  skillSchema,
  socialLinkSchema,
} from "@portfolio/shared";
import { z } from "zod";
import type { PortfolioApi } from "../api-client.js";
import {
  CACHE_NOTE,
  CREATE,
  DELETE,
  fail,
  idSchema,
  isEmptyPatch,
  MEDIA_NOTE,
  pick,
  READ,
  REORDER,
  run,
  UPDATE,
} from "./helpers.js";

type Row = Record<string, unknown> & { id: number };

interface ContentType {
  path: string;
  /** Tool name suffix: create_<singular>, update_<singular>. */
  singular: string;
  schema: z.ZodObject;
  /** Compact fields for list_content (full rows can carry long Markdown). */
  summary: (row: Row) => Record<string, unknown>;
  reorderable: boolean;
  hint: string;
}

const fields =
  (...keys: string[]) =>
  (row: Row) =>
    pick(row, keys);

/** Collections, keyed by the `type` argument of the generic tools. */
const TYPES = {
  projects: {
    path: "/projects",
    singular: "project",
    schema: projectSchema,
    summary: fields("id", "slug", "title", "category", "featured", "published", "sortOrder"),
    reorderable: true,
    hint: "description is Markdown; featured projects (up to 3) show on the home page; repoVisibility private hides repoUrl publicly.",
  },
  experiences: {
    path: "/experiences",
    singular: "experience",
    schema: experienceSchema,
    summary: fields(
      "id",
      "company",
      "position",
      "employmentType",
      "startDate",
      "endDate",
      "published",
      "sortOrder",
    ),
    reorderable: true,
    hint: "Dates are YYYY-MM or YYYY-MM-DD; endDate null means current. description is Markdown.",
  },
  achievements: {
    path: "/achievements",
    singular: "achievement",
    schema: achievementSchema,
    summary: fields("id", "type", "title", "issuer", "date", "published", "sortOrder"),
    reorderable: true,
    hint: "type is education, certification or award; accentColor is #RRGGBB.",
  },
  skills: {
    path: "/skills",
    singular: "skill",
    schema: skillSchema,
    summary: fields("id", "name", "category", "level", "published", "sortOrder"),
    reorderable: true,
    hint: "level is 0-100 or null.",
  },
  social_links: {
    path: "/social-links",
    singular: "social_link",
    schema: socialLinkSchema,
    summary: fields("id", "platform", "label", "url", "visible", "sortOrder"),
    reorderable: true,
    hint: "url must be http(s) or mailto; visible:false hides it.",
  },
  activities: {
    path: "/activities",
    singular: "activity",
    schema: activitySchema,
    summary: (row) => ({
      ...pick(row, ["id", "title", "organization", "date", "published", "sortOrder"]),
      imageCount: Array.isArray(row.images) ? row.images.length : 0,
    }),
    reorderable: true,
    hint: "Gallery images are managed with attach_activity_image / detach_activity_image / reorder_activity_images.",
  },
  blog_posts: {
    path: "/blog",
    singular: "blog_post",
    schema: blogPostSchema,
    summary: fields("id", "slug", "title", "status", "publishedAt", "featured", "tags"),
    reorderable: false,
    hint: "content is Markdown. New posts are drafts: publish with set_blog_post_status. The blog section must be enabled to be visible.",
  },
} satisfies Record<string, ContentType>;

type TypeKey = keyof typeof TYPES;
const TYPE_KEYS = Object.keys(TYPES) as [TypeKey, ...TypeKey[]];
const typeArg = z.enum(TYPE_KEYS);
const reorderableKeys = TYPE_KEYS.filter((k) => TYPES[k].reorderable) as [TypeKey, ...TypeKey[]];

export function registerContentTools(server: McpServer, api: PortfolioApi): void {
  server.registerTool(
    "list_content",
    {
      title: "List content items",
      description: `Compact list of one content type, in display order. Use get_content for full fields. Types: ${TYPE_KEYS.join(", ")}.`,
      inputSchema: z.object({ type: typeArg }),
      annotations: READ,
    },
    ({ type }) =>
      run(async () => {
        const { items } = await api.get<{ items: Row[] }>(TYPES[type].path);
        return { type, count: items.length, items: items.map(TYPES[type].summary) };
      }),
  );

  server.registerTool(
    "get_content",
    {
      title: "Get one content item",
      description: "Every field of one item, including Markdown bodies and expanded media.",
      inputSchema: z.object({ type: typeArg, id: idSchema }),
      annotations: READ,
    },
    ({ type, id }) => run(() => api.get(`${TYPES[type].path}/${id}`)),
  );

  server.registerTool(
    "delete_content",
    {
      title: "Delete a content item",
      description:
        "Permanently deletes an item; media used only by it is deleted from Cloudinary too. " +
        "To just hide something prefer update_* with published:false (social links: visible:false, blog: status draft). Confirm with the user first.",
      inputSchema: z.object({ type: typeArg, id: idSchema }),
      annotations: DELETE,
    },
    ({ type, id }) =>
      run(async () => {
        await api.delete(`${TYPES[type].path}/${id}`);
        return { deleted: { type, id } };
      }),
  );

  server.registerTool(
    "reorder_content",
    {
      title: "Reorder content items",
      description: `Set the display order of one type. ids should list every item of that type (from list_content). ${CACHE_NOTE}`,
      inputSchema: z.object({ type: z.enum(reorderableKeys), ids: reorderSchema.shape.ids }),
      annotations: REORDER,
    },
    ({ type, ids }) =>
      run(async () => {
        await api.patch(`${TYPES[type].path}/reorder`, { ids });
        return { reordered: type, ids };
      }),
  );

  for (const def of Object.values(TYPES) as ContentType[]) {
    server.registerTool(
      `create_${def.singular}`,
      {
        title: `Create ${def.singular.replace("_", " ")}`,
        description: `Create one item (added at the end of the list). ${def.hint} ${MEDIA_NOTE}`,
        inputSchema: def.schema,
        annotations: CREATE,
      },
      (input) => run(() => api.post(def.path, input)),
    );

    server.registerTool(
      `update_${def.singular}`,
      {
        title: `Update ${def.singular.replace("_", " ")}`,
        description: `Change fields of one item; only passed fields change. ${def.hint} ${MEDIA_NOTE} ${CACHE_NOTE}`,
        inputSchema: def.schema.partial().extend({ id: idSchema }),
        annotations: UPDATE,
      },
      // def.schema is the generic ZodObject here, so args arrive untyped; the SDK has validated them.
      ({ id, ...patch }) =>
        isEmptyPatch(patch)
          ? fail("Nothing to update: pass at least one field besides id.")
          : run(() => api.patch(`${def.path}/${id}`, patch)),
    );
  }

  server.registerTool(
    "set_blog_post_status",
    {
      title: "Publish or unpublish a blog post",
      description: `published makes the post public (first publish sets publishedAt); draft hides it. ${CACHE_NOTE}`,
      inputSchema: z.object({ id: idSchema, status: z.enum(["draft", "published"]) }),
      annotations: UPDATE,
    },
    ({ id, status }) =>
      run(() => api.post(`/blog/${id}/${status === "published" ? "publish" : "unpublish"}`)),
  );

  server.registerTool(
    "attach_activity_image",
    {
      title: "Add an image to an activity gallery",
      description: `Appends an image (media id from list_media) to an activity's gallery. ${CACHE_NOTE}`,
      inputSchema: z.object({ activityId: idSchema, mediaId: idSchema }),
      annotations: CREATE,
    },
    ({ activityId, mediaId }) =>
      run(() => api.post(`/activities/${activityId}/images`, { mediaId })),
  );

  server.registerTool(
    "detach_activity_image",
    {
      title: "Remove an image from an activity gallery",
      description:
        "Removes an image from the gallery. If nothing else uses it, the file is deleted from Cloudinary.",
      inputSchema: z.object({ activityId: idSchema, mediaId: idSchema }),
      annotations: DELETE,
    },
    ({ activityId, mediaId }) =>
      run(async () => {
        await api.delete(`/activities/${activityId}/images/${mediaId}`);
        return { detached: { activityId, mediaId } };
      }),
  );

  server.registerTool(
    "reorder_activity_images",
    {
      title: "Reorder an activity gallery",
      description: "mediaIds must list every image attached to the activity exactly once.",
      inputSchema: z.object({ activityId: idSchema, mediaIds: reorderSchema.shape.ids }),
      annotations: REORDER,
    },
    ({ activityId, mediaIds }) =>
      run(() => api.patch(`/activities/${activityId}/images`, { ids: mediaIds })),
  );
}
