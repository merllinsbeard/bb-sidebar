// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { inbox, listProps, loadInboxApp, render, stubIntersectionObservers, thread } from "./test-inbox";

import { renderSlot } from "./test-slot";

await loadInboxApp();
afterEach(() => vi.unstubAllGlobals());

it("keeps offscreen threads navigable and preserves keyboard focus when their controls mount", async () => {
  const viewport = stubIntersectionObservers();
  const threads = rows();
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

function rows() {
  return Array.from({ length: 75 }, (_, i) => thread({ id: `thr_${i}`, title: `Work ${i}` }));
}

it("protects the title of a distant link before its card mounts", async () => {
  stubIntersectionObservers();
  render(rows());
  const title = await screen.findByText("Work 48");
  expect(title.closest(".bb-thread-title")).toBeTruthy();
  expect(title.closest("[data-parent-card]")).toBeTruthy();
});

it.each(["click", "pointercancel"])("keeps the tapped link and its neighbours in place until %s", async (end) => {
  const viewport = stubIntersectionObservers();
  render(rows());
  const link = (await screen.findByText("Work 48")).closest("a")!;
  const other = screen.getByText("Work 47").closest("a")!;
  fireEvent.pointerDown(link);
  act(() => {
    viewport.notify(other, true);
    viewport.notify(link, true);
  });
  if (end === "click") fireEvent.pointerUp(link);
  expect([link.isConnected, other.isConnected]).toEqual([true, true]);
  if (end === "click") fireEvent.click(link);
  else fireEvent.pointerCancel(link);
  expect([link.isConnected, other.isConnected]).toEqual([false, false]);
});

it("keeps the last active card when selection moves on", async () => {
  stubIntersectionObservers();
  const threads = rows();
  const view = renderSlot(inbox, listProps, {
    sidebarThreads: { status: "ready", threads, projects: [] },
    rpc: { listLifecycle: () => ({ rows: [] }) },
  });
  const Inbox = inbox.component;
  await screen.findByText("Work 48");
  const card = () => screen.getByText("Work 48").closest("li")!.querySelector('[aria-label="Snooze thread"]');
  expect(card()).toBeNull();
  view.rerender(<Inbox {...listProps} activeThreadId="thr_48" />);
  expect(card()).toBeTruthy();
  view.rerender(<Inbox {...listProps} activeThreadId="thr_49" />);
  expect(card()).toBeTruthy();
});

it("waits for the end of a touch even if scrolling cancels its pointer", async () => {
  const viewport = stubIntersectionObservers();
  render(rows());
  const link = (await screen.findByText("Work 48")).closest("a")!;
  fireEvent.pointerDown(link);
  fireEvent.touchStart(link);
  act(() => viewport.notify(link, true));
  fireEvent.pointerCancel(link);
  expect(link.isConnected).toBe(true);
  fireEvent.touchCancel(link);
  expect(link.isConnected).toBe(false);
});

it("mounts pending cards as soon as the touch scrolls the list", async () => {
  const viewport = stubIntersectionObservers();
  render(rows());
  const link = (await screen.findByText("Work 48")).closest("a")!;
  const scroller = link.closest("[data-list-motion-scroller]")!;
  scroller.scrollTop = 500;
  fireEvent.touchStart(link);
  fireEvent.pointerCancel(link);
  act(() => viewport.notify(link, true));
  expect(link.isConnected).toBe(true);
  scroller.scrollTop -= 12;
  fireEvent.scroll(scroller);
  expect(link.isConnected).toBe(false);
  const next = screen.getByText("Work 49").closest("a")!;
  act(() => viewport.notify(next, true));
  expect(next.isConnected).toBe(false);
});

it("keeps a touch that stops momentum on its original link until click", async () => {
  const viewport = stubIntersectionObservers();
  render(rows());
  const link = (await screen.findByText("Work 48")).closest("a")!;
  const scroller = link.closest("[data-list-motion-scroller]")!;
  scroller.scrollTop = 500;
  fireEvent.touchStart(link);
  act(() => viewport.notify(link, true));
  fireEvent.scroll(scroller);
  scroller.scrollTop += 1;
  fireEvent.scroll(scroller);
  fireEvent.touchEnd(link);
  expect(link.isConnected).toBe(true);
  fireEvent.click(link);
  expect(link.isConnected).toBe(false);
});

async function touchedList() {
  const viewport = stubIntersectionObservers();
  let settled: Array<{ threadId: string; settledAt: number; snoozedUntil: null; snoozedAt: null }> = [];
  const view = renderSlot(inbox, listProps, {
    sidebarThreads: { status: "ready", threads: rows(), projects: [] },
    realtimeConnectionState: "connected",
    rpc: { evaluateAutoSettle: () => ({ changedThreadIds: [] }), listLifecycle: () => ({ rows: settled }) },
  });
  const removed = (await screen.findByText("Work 48")).closest("a")!;
  const kept = screen.getByText("Work 49").closest("a")!;
  async function settle() {
    settled = [{ threadId: "thr_48", settledAt: Date.now(), snoozedUntil: null, snoozedAt: null }];
    await view.behavior.setRealtimeConnectionState("reconnecting");
    await view.behavior.setRealtimeConnectionState("connected");
    await waitFor(() => expect(removed.isConnected).toBe(false));
  }
  return { viewport, view, removed, kept, settle };
}
const touch = (target: Element) => ({ target }) as unknown as Touch;
const pause = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 500)));

it.each(["touchEnd", "touchCancel"] as const)("mounts other cards after a removed row gets %s", async (finish) => {
  const { viewport, removed, kept, settle } = await touchedList();
  fireEvent.touchStart(removed);
  await settle();
  // The browser still sends this to the removed link, so the document never hears it.
  fireEvent[finish](removed);
  act(() => viewport.notify(kept, true));
  await waitFor(() => expect(kept.isConnected).toBe(false));
});

it.each(["first", "second"])(
  "keeps the row under one finger when the %s finger leaves a removed row",
  async (order) => {
    const { viewport, removed, kept, settle } = await touchedList();
    for (const link of order === "first" ? [removed, kept] : [kept, removed]) fireEvent.touchStart(link);
    await settle();
    act(() => viewport.notify(kept, true));
    fireEvent.touchEnd(removed, { touches: [touch(kept)] });
    await pause();
    expect(kept.isConnected).toBe(true);
    fireEvent.touchEnd(kept, { touches: [] });
    await waitFor(() => expect(kept.isConnected).toBe(false));
  },
);

it("ignores a touch that ends after the list unmounts", async () => {
  const { view, removed } = await touchedList();
  fireEvent.touchStart(removed);
  view.lifecycle.unmount();
  const timers = vi.spyOn(window, "setTimeout");
  fireEvent.touchEnd(removed);
  expect(timers).not.toHaveBeenCalled();
  timers.mockRestore();
});
