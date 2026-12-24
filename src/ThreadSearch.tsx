import { useMemo, useRef, useState, type RefObject } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { useSidebarRead } from "./bb-sdk";
import { Icon } from "./components/Icon";
import { useInboxActions, useInboxActivity, useInboxEnvironment } from "./InboxContext";
import { placeOnRowShelves, sortByCreatedAtDescending, threadDisplayTitle } from "./inbox";
import { matchesSectionFilter } from "./section-colors";
import { CompactRow } from "./CompactRow";
import { projectIconUrl } from "./project-icons";
import { SETTLED_PAGE_SIZE } from "./ThreadInboxShelves";

type SearchControls = {
  setQuery: (query: string | null) => void;
  trigger: RefObject<HTMLButtonElement | null>;
};

export function ThreadSearchButton({ query, setQuery, trigger }: SearchControls & { query: string | null }) {
  const open = query !== null;
  const label = open ? "Close thread search" : "Search threads";
  return (
    <button
      ref={trigger}
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={open}
      className="flex size-7 shrink-0 items-center justify-center rounded-md text-subtle-foreground hover:bg-state-hover focus-visible:ring-1 focus-visible:ring-ring max-md:pointer-coarse:size-8"
      onClick={() => setQuery(open ? null : "")}
    >
      <Icon name={open ? "CircleX" : "Search"} className="size-4" aria-hidden="true" />
    </button>
  );
}

export function ThreadSearch({
  threads,
  query,
  setQuery,
  trigger,
}: SearchControls & {
  threads: readonly PluginSidebarThread[];
  query: string;
}) {
  const { projectNameById, projectIconRevision, sectionFilter, activeSortMode } = useInboxEnvironment();
  const { activeThreadId } = useInboxActivity();
  const { onNavigate } = useInboxActions();
  const resultList = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(SETTLED_PAGE_SIZE);
  const [editing, setEditing] = useState<string | null>(null);
  const index = useSidebarRead("getTitleIndex").data;
  const results = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/);
    if (!tokens[0]) return [];
    const candidates =
      sectionFilter === null || activeSortMode === "section"
        ? threads
        : placeOnRowShelves(threads, (row) => matchesSectionFilter(row, sectionFilter))
            .filter(({ shelf }) => shelf)
            .map(({ thread }) => thread);
    return sortByCreatedAtDescending(
      candidates.filter((thread) => {
        const info = index?.[thread.id];
        const text = [
          threadDisplayTitle(thread),
          thread.title,
          thread.titleFallback,
          projectNameById.get(thread.projectId),
          info?.title,
          info?.description,
          info?.suggestion,
          info?.activity,
          ...(info?.history ?? []),
        ]
          .join(" ")
          .toLowerCase();
        return tokens.every((token) => text.includes(token));
      }),
    );
  }, [query, threads, index, sectionFilter, activeSortMode, projectNameById]);

  return (
    <>
      <input
        ref={focusSearch}
        type="search"
        aria-label="Search threads"
        placeholder="Search topics or old titles"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setLimit(SETTLED_PAGE_SIZE);
          resultList.current?.scrollTo?.(0, 0);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setQuery(null);
            trigger.current?.focus();
          } else if (event.key === "Enter") {
            event.preventDefault();
            resultList.current?.querySelector("a")?.click();
          }
        }}
        className="mx-2 mb-1 min-h-7 shrink-0 rounded-md bg-state-hover px-2 text-xs text-sidebar-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
      {query.trim() ? (
        <div
          ref={resultList}
          aria-label="Thread search results"
          role="region"
          className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2"
        >
          <p
            role="status"
            className={results.length ? "sr-only" : "px-2 py-6 text-center text-xs text-muted-foreground"}
          >
            {results.length ? `${results.length} results` : "No matching threads"}
          </p>
          {results.slice(0, limit).map((thread) => {
            const project = projectNameById.get(thread.projectId);
            const title = threadDisplayTitle(thread);
            return (
              <CompactRow
                key={thread.id}
                thread={thread}
                tone="normal"
                projectName={project ?? null}
                projectIconUrl={projectIconUrl(thread.projectId, projectIconRevision)}
                label={project ? `${project} · ${title}` : title}
                isActive={thread.id === activeThreadId}
                isRenaming={editing === thread.id}
                onRenamingChange={(open) => setEditing(open ? thread.id : null)}
                onOpen={onNavigate}
                trailing={null}
              />
            );
          })}
          {results.length > limit ? (
            <button
              type="button"
              className="w-full rounded-md py-1 text-xs text-muted-foreground hover:bg-state-hover"
              onClick={() => setLimit(limit + SETTLED_PAGE_SIZE)}
            >
              Show more results
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function focusSearch(input: HTMLInputElement | null) {
  input?.focus();
}
