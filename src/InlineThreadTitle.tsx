import { useLayoutEffect, useRef, useState } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { useSidebarRead } from "./bb-sdk";
import { cn } from "./lib/utils";
import { threadDisplayTitle, threadStoredTitle, threadTitleHasMentions } from "./inbox";
import { ThreadTitle } from "./ThreadTitle";
import type { TitleInfo } from "./title-info";
import { useTitleChange } from "./useTitleChange";

type Props = {
  thread: PluginSidebarThread;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  className?: string;
};

export function InlineThreadTitle({ thread, editing, onEditingChange, className }: Props) {
  const [pending, setPending] = useState<string | null>(null);
  const info = useSidebarRead("getTitleIndex").data?.[thread.id];
  if (editing) {
    return (
      <TitleEditor
        info={info}
        key={thread.id}
        thread={thread}
        onEditingChange={onEditingChange}
        className={className}
        setPending={setPending}
      />
    );
  }
  const locked = info?.locked && info.title === thread.title;
  const label = (
    <ThreadTitle
      threadId={thread.id}
      title={pending ?? threadDisplayTitle(thread)}
      mentions={!pending && threadTitleHasMentions(thread)}
      className={locked ? "min-w-0 truncate" : className}
    />
  );
  if (!locked) return label;
  return (
    <span className={cn("inline-flex min-w-0 max-w-full items-center gap-1", className)}>
      {label}
      <span title="Manual title protected" aria-hidden="true" className="shrink-0 text-muted-foreground">
        <svg
          viewBox="0 0 24 24"
          className="size-3"
          stroke="currentColor"
          fill="none"
          strokeWidth="2"
          aria-hidden="true"
        >
          <rect x="5" y="10" width="14" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
      </span>
    </span>
  );
}

function TitleEditor({
  info,
  thread,
  onEditingChange,
  className,
  setPending,
}: Omit<Props, "editing"> & { info: TitleInfo | undefined; setPending: (title: string | null) => void }) {
  // A concurrent rename must neither replace the draft nor move its expected title.
  const [original] = useState(thread);
  const title = threadStoredTitle(original);
  const change = useTitleChange(original.id, original.title);
  const suggestion = info?.suggestion?.trim() || info?.history.find((old) => old !== title) || title;
  const [draft, setDraft] = useState(title);
  const dirty = useRef(false);
  const finished = useRef(false);

  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    onEditingChange(false);
    const nextTitle = draft.trim();
    if (save && nextTitle && nextTitle !== title) {
      setPending(nextTitle);
      void change({ action: "manual", title: nextTitle }).finally(() => setPending(null));
    }
  };
  const latest = useRef(finish);
  latest.current = finish;
  useLayoutEffect(() => {
    // Removing a focused row can unmount the input without a blur event.
    return () => {
      if (dirty.current) latest.current(true);
    };
  }, []);

  return (
    <input
      autoFocus
      aria-label={`Rename ${threadDisplayTitle(original)}`}
      placeholder={`Tab · ${suggestion}`}
      title={`Clear and press Tab to insert “${suggestion}”`}
      value={draft}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => {
        dirty.current = true;
        setDraft(event.currentTarget.value);
      }}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Tab" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !draft) {
          event.preventDefault();
          dirty.current = true;
          setDraft(suggestion);
        } else if (event.key === "Enter") {
          event.preventDefault();
          finish(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
      className={cn(
        "h-6 w-full min-w-0 appearance-none rounded border border-solid border-border bg-background px-1.5 text-inherit text-foreground shadow-none outline-none focus:border-ring",
        className,
      )}
    />
  );
}
