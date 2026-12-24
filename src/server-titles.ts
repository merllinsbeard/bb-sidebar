import type { ServerContext, ServerHandlers } from "./server-context";
import { TITLE_INDEX_TAG } from "./rpc-tags";
import type { TitleInfo } from "./title-info";

export const TITLE_MIGRATION = `CREATE TABLE IF NOT EXISTS sidebar_titles (
  thread_id TEXT PRIMARY KEY,
  state TEXT NOT NULL
)`;

type Previous = { title: string; locked: boolean };
type State = Omit<TitleInfo, "history"> & { history: Previous[]; observed?: boolean };
type Row = { thread_id: string; state: string };

interface Refinement {
  threadId: string;
  title?: string;
  expectedTitle?: string | null;
  description?: string;
  suggestion?: string;
  activity?: string;
}

function present({ observed: _observed, ...state }: State): TitleInfo {
  const history = state.history.map((entry) => entry.title);
  return { ...state, history, suggestion: state.suggestion ?? history.find((title) => title !== state.title) ?? null };
}

function replace(state: State, title: string | null, locked: boolean) {
  if (state.title === title && state.locked === locked) return;
  if (state.title !== null) {
    state.history.unshift({ title: state.title, locked: state.locked });
    state.history.splice(20);
  }
  delete state.observed;
  state.title = title;
  state.locked = locked;
  if (state.suggestion === title) state.suggestion = null;
}

function reconcile(saved: State | undefined, title: string | null): State {
  if (!saved) return { title, locked: title !== null, history: [], description: "", activity: "", suggestion: null };
  // BB assigns its first native title after thread.created. Other unknown edits may be manual.
  if (saved.title !== title) {
    replace(saved, title, saved.title !== null && title !== null);
    saved.observed = true;
  }
  return saved;
}

export function createServerTitles({ bb, db }: ServerContext) {
  const read = db.prepare("SELECT state FROM sidebar_titles WHERE thread_id = ?");
  const write = db.prepare(
    "INSERT INTO sidebar_titles(thread_id, state) VALUES (?, ?) ON CONFLICT(thread_id) DO UPDATE SET state = excluded.state WHERE state <> excluded.state",
  );
  const pending = new Map<string, Promise<void>>();

  function serial<T>(id: string, run: () => Promise<T>): Promise<T> {
    const task = (pending.get(id) ?? Promise.resolve()).then(run);
    const clear = () => {
      if (pending.get(id) === tail) pending.delete(id);
    };
    const tail = task.then(clear, clear);
    pending.set(id, tail);
    return task;
  }

  bb.events.on("thread.deleted", ({ thread }) =>
    serial(thread.id, async () => {
      if (db.prepare("DELETE FROM sidebar_titles WHERE thread_id = ?").run(thread.id).changes)
        bb.rpc.experimental_invalidate([TITLE_INDEX_TAG]);
    }),
  );

  function load(id: string): State | undefined {
    const row = read.get(id) as Pick<Row, "state"> | undefined;
    return row && JSON.parse(row.state);
  }

  function save(id: string, state: State) {
    if (write.run(id, JSON.stringify(state)).changes) bb.rpc.experimental_invalidate([TITLE_INDEX_TAG]);
    return present(state);
  }

  async function getTitleIndex(): Promise<Record<string, TitleInfo>> {
    const rows = db.prepare("SELECT thread_id, state FROM sidebar_titles").all() as Row[];
    return Object.fromEntries(rows.map((row) => [row.thread_id, present(JSON.parse(row.state))]));
  }

  async function current(threadId: string) {
    const { title } = await bb.sdk.threads.get({ threadId });
    return reconcile(load(threadId), title);
  }

  async function commit(threadId: string, original: string | null, state: State) {
    if (state.title !== original) await bb.sdk.threads.update({ threadId, title: state.title });
    return save(threadId, state);
  }

  function changeTitle({ threadId, action, title, expectedTitle }: Parameters<ServerHandlers["changeTitle"]>[0]) {
    return serial(threadId, async () => {
      const state = await current(threadId);
      if (state.title !== expectedTitle) {
        save(threadId, state);
        throw new Error("The title changed. Reopen the editor and try again.");
      }
      switch (action) {
        case "manual":
          if (!title?.trim()) throw new Error("Enter a title.");
          replace(state, title.trim(), true);
          break;
        case "unlock":
          replace(state, state.title, false);
          break;
        case "undo": {
          const prior = state.history.shift();
          if (!prior) throw new Error("No earlier title.");
          if (prior.title !== state.title) state.suggestion = state.title;
          delete state.observed;
          Object.assign(state, prior);
          break;
        }
      }
      return commit(threadId, expectedTitle, state);
    });
  }

  function refine({ threadId, title, suggestion, description, activity, expectedTitle }: Refinement) {
    return serial(threadId, async () => {
      const state = await current(threadId);
      const original = state.title;
      if (description !== undefined) state.description = description.trim();
      if (activity !== undefined) state.activity = activity.trim();
      const proposal = title?.trim();
      if (proposal && proposal !== original) {
        if (state.locked || (expectedTitle !== undefined && expectedTitle !== original)) state.suggestion = proposal;
        else {
          replace(state, proposal, false);
          state.suggestion = null;
        }
      }
      if (suggestion && suggestion !== state.title && (!proposal || state.title === proposal))
        state.suggestion = suggestion;
      return commit(threadId, original, state);
    });
  }

  function observe(threadId: string, title: string | null) {
    return serial(threadId, async () => {
      const saved = load(threadId);
      if (saved?.title === title) return;
      if (saved && (await bb.sdk.threads.get({ threadId })).title !== title) return;
      save(threadId, reconcile(saved, title));
    });
  }

  function noteGenerated(threadId: string, previous: string | null, title: string) {
    return serial(threadId, async () => {
      const live = (await bb.sdk.threads.get({ threadId })).title;
      const saved = load(threadId);
      if (live !== title) {
        const newer = saved ?? reconcile(undefined, live);
        if (newer.title !== live) replace(newer, live, live !== null);
        return save(threadId, newer);
      }
      const state = saved ?? reconcile(undefined, previous);
      if (state.title === title && title !== previous) {
        if (!state.observed) return save(threadId, state);
        const beforeObservation = state.history.shift();
        state.title = beforeObservation?.title ?? previous;
        state.locked = beforeObservation?.locked ?? false;
        delete state.observed;
      }
      if (state.title !== previous && state.title !== title) {
        state.suggestion = title;
        return commit(threadId, live, state);
      }
      if (title !== previous) replace(state, title, false);
      return save(threadId, state);
    });
  }

  return { getTitleIndex, changeTitle, refine, observe, noteGenerated };
}
