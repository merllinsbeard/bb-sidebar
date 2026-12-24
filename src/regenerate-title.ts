import type { createServerTitles } from "./server-titles";
import type { BbPluginApi } from "@get-bb/plugin-sdk";

/** A failure that retrying the same thread cannot fix; the message stays user-facing. */
export class PermanentTitleError extends Error {}

interface TitleGenerationOptions {
  onlyIfUntitled?: boolean;
  expectedTitle?: string | null;
}

/**
 * BB saves the generated title unconditionally. Reconcile any overlapping edit after it returns.
 */
export function createTitleRegenerator(
  bb: BbPluginApi,
  noteGenerated?: ReturnType<typeof createServerTitles>["noteGenerated"],
) {
  const pending = new Map<string, Promise<{ title: string; changed: boolean }>>();
  const controller = new AbortController();

  bb.onDispose(async () => {
    controller.abort();
    await Promise.allSettled([...pending.values()]);
  });

  async function generate(threadId: string, options: TitleGenerationOptions) {
    const original = await bb.sdk.threads.get({ threadId, signal: controller.signal });
    if (options.expectedTitle !== undefined && original.title !== options.expectedTitle)
      throw new PermanentTitleError("The title changed. Reopen the menu and try again.");
    if (options.onlyIfUntitled) {
      if (original.title !== null) throw new PermanentTitleError("The thread already has a title");
      if (original.visibility !== "visible" || original.archivedAt !== null || original.deletedAt !== null)
        throw new PermanentTitleError("The thread is no longer available for automatic naming");
    }
    controller.signal.throwIfAborted();
    const updated = await bb.sdk.threads.experimental_regenerateTitle({ threadId, signal: controller.signal });
    if (!updated.title) throw new Error("bb did not generate a title");
    const saved = await noteGenerated?.(threadId, original.title, updated.title);
    const title = saved?.title ?? updated.title;
    return { title, changed: title !== original.title };
  }

  return (threadId: string, options: TitleGenerationOptions = {}) => {
    const existing = pending.get(threadId);
    if (existing) return existing;
    const task = generate(threadId, options).finally(() => pending.delete(threadId));
    pending.set(threadId, task);
    return task;
  };
}
