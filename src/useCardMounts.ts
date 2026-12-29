import { useEffect, useState } from "react";
import { restoreThreadFocus } from "./ThreadCard";

function createCardMounts() {
  const shown = new Set<string>();
  const pending = new Set<string>();
  const listeners = new Map<string, () => void>();
  let observer: IntersectionObserver | undefined;
  let root: Element | null = null;
  let held = false;
  let touching = false;
  let fallback: number | undefined;

  function release() {
    window.clearTimeout(fallback);
    held = false;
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
      held = true;
      touching = event.type === "touchstart";
    }
  }
  function end(event: Event) {
    if (touching && event.type === "pointerup") return;
    if (held) {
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
        if (!held) release();
      },
      { root, rootMargin: "550px 0px" },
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
