import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { restoreThreadFocus, ThreadCard, type ThreadReorderControls } from "./ThreadCard";
import { memo, useCallback, useState } from "react";
import { useInboxEnvironment, useInboxActions, useInboxActivity } from "./InboxContext";
import { sortsActiveByTime, type ActiveSortMode } from "./inbox-layout";
import { threadDisplayTitle } from "./inbox";
import { DEFAULT_SIDEBAR_SETTINGS } from "./sidebar-settings";

type ActiveShelfKind = "pinned" | "inbox";

export type InboxThreadOptions = {
  reorderable?: boolean;
  showProject?: boolean;
  showSection?: boolean;
  compact?: boolean;
  renameShelf?: "active" | "working" | "inactive";
  showEnvironment?: boolean;
  showChildAttention?: boolean;
};

const NO_CHILDREN: readonly PluginSidebarThread[] = [];

type ReorderControls = (thread: PluginSidebarThread, shelf: ActiveShelfKind) => ThreadReorderControls;

// The wrapper receives stable row inputs. Menu hooks and card rendering stay
// behind this boundary when another shelf expands or collapses.
const InboxThread = memo(function InboxThread({
  thread,
  defer,
  shelf,
  reorderable,
  showProject,
  showSection,
  compact,
  renameShelf,
  showEnvironment,
  showChildAttention,
  isWoke,
  childrenExpanded,
  threadReorderControls,
  activeSortMode,
}: {
  thread: PluginSidebarThread;
  defer: boolean;
  shelf: ActiveShelfKind;
  reorderable: boolean;
  showProject: boolean;
  showSection: boolean;
  compact: boolean;
  renameShelf: "active" | "working" | "inactive";
  showEnvironment: boolean;
  showChildAttention: boolean;
  isWoke: boolean;
  childrenExpanded: boolean;
  threadReorderControls: ReorderControls;
  activeSortMode: ActiveSortMode;
}) {
  const { sidebarSettings, lifecycle, childrenByParentId } = useInboxEnvironment();
  const { activeThreadId } = useInboxActivity();
  const { setRenamingShelfLocks, onNavigate } = useInboxActions();
  const settings = sidebarSettings ?? DEFAULT_SIDEBAR_SETTINGS;
  const onRenamingChange = useCallback(
    (editing: boolean) => {
      setRenamingShelfLocks((current) => {
        const next = new Map(current);
        if (editing) next.set(thread.id, renameShelf);
        else next.delete(thread.id);
        return next;
      });
    },
    [thread.id, renameShelf, setRenamingShelfLocks],
  );
  const [mounted, setMounted] = useState(!defer);
  const observe = useCallback(
    (link: HTMLAnchorElement | null) => {
      if (!link) return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) setMounted(true);
        },
        { root: link.closest("[data-list-motion-scroller]"), rootMargin: "320px 0px" },
      );
      observer.observe(link);
      return () => {
        observer.disconnect();
        restoreThreadFocus(link, thread.id);
      };
    },
    [thread.id],
  );
  if (!mounted && defer && !childrenExpanded && !isWoke && !childrenByParentId.has(thread.id)) {
    return (
      <li className="list-none" data-thread-row="">
        <a
          ref={observe}
          href={thread.href}
          data-sidebar-thread-id={thread.id}
          data-sidebar-thread-shortcut-target=""
          style={{ alignContent: "center" }}
          className="block truncate px-2 min-h-[var(--bb-sidebar-row-height,28px)] max-md:pointer-coarse:min-h-[var(--bb-sidebar-row-height-coarse,36px)] text-sidebar-foreground"
          onClick={onNavigate}
          draggable={false}
        >
          {threadDisplayTitle(thread)}
        </a>
      </li>
    );
  }
  return (
    <ThreadCard
      thread={thread}
      showProject={showProject}
      showSection={showSection}
      projectIconOnly={renameShelf !== "inactive" && settings.compactProjectIconOnly}
      showEnvironment={showEnvironment}
      isActive={thread.id === activeThreadId}
      isWoke={isWoke}
      canPark={lifecycle.canPark(thread)}
      onRenamingChange={onRenamingChange}
      childThreads={childrenByParentId.get(thread.id) ?? NO_CHILDREN}
      childrenExpanded={childrenExpanded}
      showRunningChildrenWhenCollapsed={showChildAttention && settings.showRunningChildrenWhenCollapsed}
      reorder={
        !reorderable ||
        (shelf === "pinned" && thread.pinSortKey == null) ||
        (shelf === "inbox" && sortsActiveByTime(activeSortMode))
          ? undefined
          : threadReorderControls(thread, shelf)
      }
      compactWhenWorking={compact || settings.threadDisplay === "compact-working"}
      compactAlways={
        settings.threadDisplay === "compact-all" &&
        !(shelf === "pinned" && settings.keepPinnedThreadsFull) &&
        !(isWoke && settings.keepWokeThreadsFull)
      }
    />
  );
});

export function createInboxThreadRenderer({
  deferRows,
  activeListThreadId,
  wokeThreadIds,
  expandedChildParentIds,
  threadReorderControls,
  activeSortMode,
}: {
  deferRows: boolean;
  activeListThreadId: string | null;
  wokeThreadIds: ReadonlySet<string>;
  expandedChildParentIds: ReadonlySet<string>;
  threadReorderControls: ReorderControls;
  activeSortMode: ActiveSortMode;
}) {
  return (
    thread: PluginSidebarThread,
    shelf: ActiveShelfKind,
    {
      reorderable = true,
      showProject = true,
      showSection = true,
      compact = false,
      renameShelf = "active",
      showEnvironment = true,
      showChildAttention = true,
    }: InboxThreadOptions = {},
  ) => (
    <InboxThread
      key={thread.id}
      defer={deferRows && thread.id !== activeListThreadId && typeof IntersectionObserver === "function"}
      thread={thread}
      shelf={shelf}
      reorderable={reorderable}
      showProject={showProject}
      showSection={showSection}
      compact={compact}
      renameShelf={renameShelf}
      showEnvironment={showEnvironment}
      showChildAttention={showChildAttention}
      isWoke={wokeThreadIds.has(thread.id)}
      childrenExpanded={expandedChildParentIds.has(thread.id)}
      threadReorderControls={threadReorderControls}
      activeSortMode={activeSortMode}
    />
  );
}
