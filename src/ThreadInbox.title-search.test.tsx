// @vitest-environment jsdom
import { expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { inbox, listProps, loadInboxApp, thread } from "./test-inbox";
import { renderSlot } from "./test-slot";
import { TITLE_INDEX_TAG } from "./rpc-tags";

await loadInboxApp();

function renderSearch() {
  let activity = "Checking routes";
  const slot = renderSlot(inbox, listProps, {
    sidebarThreads: {
      status: "ready",
      projects: ["Alpha", "Beta"].map((name) => ({ id: name, name, href: "", settingsHref: "", isPersonal: false })),
      threads: [
        thread({ id: "vpn", projectId: "Alpha", title: "VPN setup", titleFallback: "Fix laptop" }),
        thread({ id: "log", projectId: "Alpha", title: "VPN logs", parentThreadId: "vpn" }),
        thread({ id: "beta", projectId: "Beta", title: "VPN access" }),
        thread({ id: "gone", projectId: "Alpha", title: "VPN archived", isArchived: true }),
      ],
    },
    rpc: {
      listLifecycle: () => ({ rows: [] }),
      getTitleIndex: () => ({
        vpn: {
          title: "VPN setup",
          locked: true,
          suggestion: "Network preferences",
          description: "Remove duplicate profile",
          activity,
          history: ["Настройка сети", "Old connection"],
        },
      }),
    },
  });
  return {
    slot,
    updateActivity: async () => {
      activity = "Saving changes";
      await slot.behavior.experimental_invalidateRpc([TITLE_INDEX_TAG]);
    },
  };
}

function openSearch() {
  fireEvent.click(screen.getByRole("button", { name: "Search threads" }));
  return screen.getByRole("searchbox", { name: "Search threads" });
}

it("matches words across titles, history, fallback and details, and opens the first result with Enter", async () => {
  const { slot } = renderSearch();
  const input = openSearch();
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: "  connection   СЕТИ routes VPN profile preferences LAPTOP " } });
  const results = within(screen.getByRole("region", { name: "Thread search results" }));
  expect(await results.findByRole("link", { name: "Alpha · VPN setup" })).toBeDefined();
  expect(results.getAllByRole("link")).toHaveLength(1);
  fireEvent.keyDown(input, { key: "Enter" });
  expect(slot.linkCalls).toEqual([{ href: "/projects/Alpha/threads/vpn", split: false }]);
  fireEvent.change(input, { target: { value: "VPN missing" } });
  expect(results.getByText("No matching threads")).toBeDefined();
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Search threads" }));
  expect(screen.getByRole("region", { name: "Active" })).toBeDefined();
});

it("finds children in the selected projects only and skips archived threads", () => {
  renderSearch();
  fireEvent.keyDown(screen.getByRole("button", { name: /^Project scope:/ }), { key: "Enter" });
  fireEvent.click(screen.getByRole("row", { name: "Alpha" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  fireEvent.change(openSearch(), { target: { value: "VPN" } });
  const results = within(screen.getByRole("region", { name: "Thread search results" }));
  expect(results.getAllByRole("link")).toHaveLength(2);
  expect(results.getByRole("link", { name: "Alpha · VPN logs" })).toBeDefined();
  expect(results.getByRole("link", { name: "Alpha · VPN setup" })).toBeDefined();
});

it("updates the activity in an open hover card without adding lines to the thread", async () => {
  const { updateActivity } = renderSearch();
  expect(screen.queryByText("Remove duplicate profile")).toBeNull();
  fireEvent.pointerMove(screen.getByRole("link", { name: "VPN setup" }), { pointerType: "mouse" });
  const card = await screen.findByRole("dialog", { name: "Thread details" });
  expect(await within(card).findByText("Remove duplicate profile")).toBeDefined();
  expect(card.textContent).toContain("Checking routes");
  await updateActivity();
  expect(await within(card).findByText("Saving changes")).toBeDefined();
  expect(card.textContent).not.toContain("Checking routes");
});
