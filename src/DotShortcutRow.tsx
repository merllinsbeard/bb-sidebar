import { SidebarNavigationIcon, useSidebarNavigation, useSidebarNavigationSplit } from "./bb-sdk";
import { cn } from "./lib/utils";

const DOT_NAVIGATION_ITEM_ID = "chief-of-staff/dot";

/**
 * Dedicated shortcut row for the Chief of Staff Dot panel directly under
 * bb's New thread header row, leaving the left icon rail intact.
 */
export function DotShortcutRow() {
  const { items, activeItemId, actions } = useSidebarNavigation();
  const split = useSidebarNavigationSplit(DOT_NAVIGATION_ITEM_ID);
  const item = items.find((candidate) => candidate.id === DOT_NAVIGATION_ITEM_ID);
  if (!item) return null;

  const isActive = item.id === activeItemId;
  const isSplitOpen = split.layout !== null;

  return (
    <div data-bb-sidebar-dot-container="" className="shrink-0 px-2 pb-1">
      <button
        type="button"
        data-bb-sidebar-dot-row={item.id}
        aria-current={isActive ? "page" : undefined}
        aria-busy={item.isLoading || undefined}
        aria-keyshortcuts={item.shortcut?.ariaKeyShortcuts}
        disabled={item.isDisabled || item.isLoading}
        {...split.splitProps}
        onClick={(event) => {
          actions.activate(item.id, {
            target: event.metaKey || event.ctrlKey ? "split" : "current",
          });
        }}
        className={cn(
          "flex h-[var(--bb-sidebar-row-height,32px)] w-full min-w-0 cursor-pointer items-center justify-start gap-2 overflow-hidden rounded-md px-2 text-sm font-normal outline-none transition-colors duration-150 ease-out motion-reduce:transition-none ring-sidebar-ring focus-visible:ring-2 disabled:cursor-default disabled:opacity-70 max-md:pointer-coarse:h-[var(--bb-sidebar-row-height-coarse,40px)] max-md:pointer-coarse:[&_[data-icon-root]]:size-5",
          isActive
            ? "bg-state-active bb-sidebar-selected-row text-sidebar-foreground"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          !isActive && isSplitOpen && "bb-sidebar-open-in-split-row",
          item.isLoading && "opacity-60",
        )}
      >
        <SidebarNavigationIcon icon={item.icon} className="size-4 shrink-0 max-md:pointer-coarse:size-5" />
        <span className="bb-dot-shortcut-label min-w-0 flex-1 truncate text-left">{item.label}</span>
      </button>
    </div>
  );
}
