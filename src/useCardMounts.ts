import { useEffect, useState } from "react";
import { restoreThreadFocus } from "./ThreadCard";

function createCardMounts() {
  const shown = new Set<string>();
  const pending = new Set<string>();
  const listeners = new Map<string, () => void>();
  let observer: IntersectionObserver | undefined;
  let root: Element | null = null;
  let heldAt: number | null = null;
  let touching = false;
  let fallback: number | undefined;
  let listening: AbortSignal | undefined;

  function release() {
    window.clearTimeout(fallback);
    heldAt = null;
    touching = false;
    for (const id of pending) {
      shown.add(id);
      listeners.get(id)?.();
    }
    pending.clear();
  }
  function start(event: Event) {
    if (event.target instanceof Element && root?.contains(event.target)) {
      window.clearTimeout(fallback);
      heldAt = root.scrollTop;
      touching = event.type === "touchstart";
      if (touching) {
        // If its row leaves the list mid-touch, these reach only the removed target.
        for (const name of ["touchend", "touchcancel"]) {
          event.target.addEventListener(name, end, { passive: true, signal: listening });
        }
      }
    }
  }
  function onScroll(event: Event) {
    if (heldAt !== null && root && event.target === root && Math.abs(root.scrollTop - heldAt) >= 5) release();
  }
  function touchesRow(event: Event) {
    const touches = (event as Partial<TouchEvent>).touches ?? [];
    return Array.from(touches).some(({ target }) => target instanceof Node && root?.contains(target));
  }
  function end(event: Event) {
    if (touching && event.type === "pointerup") return;
    if (heldAt !== null && !touchesRow(event)) {
      window.clearTimeout(fallback);
      fallback = window.setTimeout(release, 400);
    }
  }
  function observe(link: HTMLAnchorElement | null) {
    if (!link) return;
    const id = link.dataset.sidebarThreadId!;
    root ??= link.closest("[data-list-motion-scroller]");
    observer ??= new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!(entry.target instanceof HTMLAnchorElement)) continue;
          const key = entry.target.dataset.sidebarThreadId!;
          if (entry.isIntersecting) pending.add(key);
          else pending.delete(key);
        }
        if (heldAt === null) release();
      },
      { root, rootMargin: "1100px 0px" },
    );
    observer.observe(link);
    return () => {
      observer?.unobserve(link);
      pending.delete(id);
      restoreThreadFocus(link, id);
      if (link.closest("[data-duo-dock-swiped]")) {
        queueMicrotask(() => {
          const card = root
            ?.querySelector(`a[data-sidebar-thread-id="${CSS.escape(id)}"]`)
            ?.closest("[data-parent-card]");
          card?.setAttribute("data-duo-dock-swiped", "");
        });
      }
    };
  }
  return {
    shown,
    observe,
    subscribe(id: string, notify: () => void) {
      listeners.set(id, notify);
      return () => {
        listeners.delete(id);
      };
    },
    listen() {
      const controller = new AbortController();
      listening = controller.signal;
      const options = { signal: controller.signal, capture: true, passive: true };
      for (const name of ["pointerdown", "touchstart"]) document.addEventListener(name, start, options);
      for (const name of ["pointerup", "touchend"]) document.addEventListener(name, end, options);
      document.addEventListener(
        "pointercancel",
        () => {
          if (!touching) release();
        },
        options,
      );
      document.addEventListener("scroll", onScroll, options);
      document.addEventListener("touchcancel", release, options);
      document.addEventListener("click", release, { signal: controller.signal });
      window.addEventListener("blur", release, { signal: controller.signal });
      return () => {
        controller.abort();
        window.clearTimeout(fallback);
      };
    },
  };
}

export function useCardMounts() {
  const [mounts] = useState(createCardMounts);
  useEffect(mounts.listen, [mounts]);
  return mounts;
}
