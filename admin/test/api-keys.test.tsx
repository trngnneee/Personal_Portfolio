import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import i18n from "@/i18n";
import { writeToken } from "@/lib/api";
import { queryClient } from "@/lib/query-client";

const DAY = 24 * 60 * 60 * 1000;
const TOKEN = `tng_${"S".repeat(43)}`;

const key = (over: Record<string, unknown>) => ({
  id: 1,
  name: "laptop",
  prefix: "tng_SSSSSSSS",
  createdAt: new Date(Date.now() - 10 * DAY).toISOString(),
  expiresAt: new Date(Date.now() + 90 * DAY).toISOString(),
  lastUsedAt: null,
  revokedAt: null,
  ...over,
});

let posts: unknown[];

beforeEach(async () => {
  await i18n.changeLanguage("en");
  queryClient.clear();
  posts = [];
  writeToken({ token: "t", expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith("/auth/me"))
        return Response.json({
          email: "me@example.com",
          lastLoginAt: null,
          passwordChangedAt: null,
        });
      if (u.endsWith("/api-keys") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        posts.push(body);
        return Response.json(
          { key: key({ id: 3, name: body.name }), token: TOKEN },
          { status: 201 },
        );
      }
      if (u.endsWith("/api-keys"))
        return Response.json({
          items: [
            key({ id: 1, name: "soon", expiresAt: new Date(Date.now() + 3 * DAY).toISOString() }),
            key({ id: 2, name: "old", revokedAt: new Date().toISOString() }),
          ],
        });
      return Response.json({ items: [] });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

describe("API keys page", () => {
  it("shows status and the expiry warning", async () => {
    window.history.pushState({}, "", "/api-keys");
    render(<App />);
    // In the table and in the warning banner.
    expect((await screen.findAllByText("soon")).length).toBe(2);
    expect(screen.getAllByText("Expiring soon").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Revoked").length).toBeGreaterThan(0);
    expect(screen.getByText("1 key expires within 7 days")).toBeInTheDocument();
    // Only the usable key can be revoked.
    expect(screen.getAllByRole("button", { name: "Revoke" })).toHaveLength(1);
  });

  it("creates a key, shows the secret once, and forgets it on close", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/api-keys");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "New API key" }));

    const dialog = await screen.findByRole("dialog");
    // Empty name: nothing is sent.
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));
    expect(posts).toEqual([]);

    await user.type(within(dialog).getByLabelText(/^Name/), "Claude Code");
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));
    await waitFor(() => expect(posts).toEqual([{ name: "Claude Code", expiresInDays: 90 }]));

    expect(await screen.findByDisplayValue(TOKEN)).toBeInTheDocument();
    expect(screen.getByText("Copy the key now — it won't be shown again")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "I've copied it" }));
    await waitFor(() => expect(screen.queryByDisplayValue(TOKEN)).not.toBeInTheDocument());
  });
});
