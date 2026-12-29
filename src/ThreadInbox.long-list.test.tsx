// @vitest-environment jsdom
import { act, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadInboxApp, render, stubIntersectionObservers, thread } from "./test-inbox";

await loadInboxApp();
afterEach(() => vi.unstubAllGlobals());

it("keeps offscreen threads navigable and preserves keyboard focus when their controls mount", async () => {
  const viewport = stubIntersectionObservers();
  const threads = Array.from({ length: 75 }, (_, i) => thread({ id: `thr_${i}`, title: `Work ${i}` }));
  render(threads);
  const title = await screen.findByText("Work 48");
  const link = title.closest("a")!;
  expect(link.getAttribute("href")).toBe(threads[48]!.href);
  expect(link.hasAttribute("data-sidebar-thread-shortcut-target")).toBe(true);
  expect(link.closest("li")!.querySelector("button")).toBeNull();
  act(() => link.focus());
  await act(async () => viewport.notify(link, true));
  const card = document.querySelector('a[data-sidebar-thread-id="thr_48"]')!;
  expect(document.activeElement).toBe(card);
  expect(card.closest("[data-parent-card]")?.querySelector('[aria-label="Snooze thread"]')).toBeTruthy();
  expect(card.closest("[data-parent-card]")?.querySelector('[aria-label="Settle thread"]')).toBeTruthy();
  expect(viewport.observers.has(link)).toBe(false);
});
