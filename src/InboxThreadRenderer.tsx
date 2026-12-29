import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { ThreadCard, type ThreadReorderControls } from "./ThreadCard";
import { memo, useCallback, useSyncExternalStore, useLayoutEffect } from "react";
import { useInboxEnvironment, useInboxActions, useInboxActivity } from "./InboxContext";
import { sortsActiveByTime, type ActiveSortMode } from "./inbox-layout";
import type { useCardMounts } from "./useCardMounts";
import { describeRowMetadata } from "./ThreadMetadata";
import { isWorkingTree } from "./working-tree";
import { useWorkingForDisplay } from "./StatusSlot";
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
  mounts,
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
  mounts: ReturnType<typeof useCardMounts>;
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
  const {
    sidebarSettings,
    lifecycle,
    childrenByParentId,
    projectNameById,
    personalProjectIds,
    sectionById,
    hasMultipleHosts,
  } = useInboxEnvironment();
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
  const mounted = useSyncExternalStore(
    useCallback((notify) => mounts.subscribe(thread.id, notify), [mounts, thread.id]),
    () => mounts.shown.has(thread.id),
  );
  const children = childrenByParentId.get(thread.id) ?? NO_CHILDREN;
  const working = useWorkingForDisplay();
  const compactAlways =
    settings.threadDisplay === "compact-all" &&
    !(shelf === "pinned" && settings.keepPinnedThreadsFull) &&
    !(isWoke && settings.keepWokeThreadsFull);
  const compactWhenWorking = compact || settings.threadDisplay === "compact-working";
  const full = mounted || !defer || childrenExpanded || isWoke;
  useLayoutEffect(() => {
    if (full) mounts.shown.add(thread.id);
  }, [mounts, thread.id, full]);
  if (!full) {
    const multiline =
      !compactAlways &&
      !(compactWhenWorking && isWorkingTree(thread, children, childrenByParentId, working)) &&
      describeRowMetadata({
        thread,
        showProject,
        isPersonalProject: personalProjectIds.has(thread.projectId),
        projectName: projectNameById.get(thread.projectId) ?? null,
        hasSection: !!(showSection && thread.sectionId && sectionById.has(thread.sectionId)),
        showEnvironment,
        hasMultipleHosts,
        childCount: children.length,
        hasOpenPorts: false,
        hasPullRequest: false,
      }).hasAny;
    return (
      <li className="list-none" data-thread-row="" data-parent-card="">
        <a
          ref={mounts.observe}
          href={thread.href}
          data-sidebar-thread-id={thread.id}
          data-sidebar-thread-shortcut-target=""
          style={{
            alignContent: "center",
            paddingInlineStart: "2rem",
            paddingBlock: multiline ? (children.length ? "0.25rem 1.625rem" : "0.25rem 1.375rem") : undefined,
          }}
          className="bb-thread-title block touch-pan-y truncate text-sm leading-5 max-md:pointer-coarse:text-base px-2 min-h-[var(--bb-sidebar-row-height,28px)] max-md:pointer-coarse:min-h-[var(--bb-sidebar-row-height-coarse,36px)] text-sidebar-foreground"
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
      childThreads={children}
      childrenExpanded={childrenExpanded}
      showRunningChildrenWhenCollapsed={showChildAttention && settings.showRunningChildrenWhenCollapsed}
      reorder={
        !reorderable ||
        (shelf === "pinned" && thread.pinSortKey == null) ||
        (shelf === "inbox" && sortsActiveByTime(activeSortMode))
          ? undefined
          : threadReorderControls(thread, shelf)
      }
      compactWhenWorking={compactWhenWorking}
      compactAlways={compactAlways}
    />
  );
});

export function createInboxThreadRenderer({
  deferRows,
  attentionParentIds,
  mounts,
  activeListThreadId,
  wokeThreadIds,
  expandedChildParentIds,
  threadReorderControls,
  activeSortMode,
}: {
  deferRows: boolean;
  attentionParentIds: ReadonlySet<string>;
  mounts: ReturnType<typeof useCardMounts>;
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
      mounts={mounts}
      defer={
        deferRows &&
        !attentionParentIds.has(thread.id) &&
        thread.id !== activeListThreadId &&
        typeof IntersectionObserver === "function"
      }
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
