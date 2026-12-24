import { afterEach, expect, it } from "vitest";
import { createFakePluginHost, makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { createServerTitles, TITLE_MIGRATION } from "./server-titles";
import { bbSidebarRpcContract } from "./contract";

const disposers: Array<() => Promise<void>> = [];
afterEach(async () => {
  await Promise.all(disposers.splice(0).map((dispose) => dispose()));
});

const threadId = "target";

function setup(initial: string | null = null) {
  const { bb, harness } = createFakePluginHost({ pluginId: "bb-sidebar" });
  disposers.push(() => harness.lifecycle.dispose());
  const db = bb.storage.database();
  bb.storage.migrate(db, [TITLE_MIGRATION]);
  const live = { title: initial };
  const sdk = harness.inspection.sdk;
  const get = () => makeThreadResponse({ id: threadId, title: live.title });
  sdk.stub("threads.get", async () => get());
  sdk.stub("threads.update", async ({ title }) => {
    live.title = title ?? null;
    return get();
  });
  const reload = () => createServerTitles({ bb, db });
  return { ...reload(), reload, live, sdk };
}

it("only accepts manual changes with a nonempty name and an explicit base", () => {
  const schema = bbSidebarRpcContract.changeTitle.input;
  const base = { threadId, action: "manual", expectedTitle: null };
  expect(schema.safeParse({ ...base, title: "Name" }).success).toBe(true);
  for (const input of [
    base,
    { ...base, title: " " },
    { ...base, title: "Name", action: "unlock" },
    { threadId, action: "undo" },
    { ...base, title: "Name", force: true },
  ]) {
    expect(schema.safeParse(input).success).toBe(false);
  }
});

it("protects unknown names while accepting suggestions and live activity across reloads", async () => {
  const titles = setup("Existing");
  const info = await titles.refine({ threadId, title: "Proposal", description: "Description", activity: "Testing" });
  expect(info).toEqual({
    title: "Existing",
    locked: true,
    suggestion: "Proposal",
    history: [],
    description: "Description",
    activity: "Testing",
  });
  expect(await titles.reload().getTitleIndex()).toEqual({ [threadId]: info });
  expect(await titles.refine({ threadId, activity: "" })).toEqual({ ...info, activity: "" });
  expect(titles.sdk.callsTo("threads.update")).toHaveLength(0);
});

it("allows refinement after native naming and restores the previous lock on each undo", async () => {
  const titles = setup();
  await titles.observe(threadId, null);
  titles.live.title = "Native";
  await titles.observe(threadId, "Native");
  expect(await titles.refine({ threadId, title: "Agent" })).toMatchObject({
    title: "Agent",
    locked: false,
    suggestion: "Native",
    history: ["Native"],
  });
  await titles.changeTitle({ threadId, action: "manual", expectedTitle: "Agent", title: "Mine" });
  expect(await titles.changeTitle({ threadId, action: "unlock", expectedTitle: "Mine" })).toMatchObject({
    title: "Mine",
    locked: false,
  });
  const undo = (expectedTitle: string) => titles.changeTitle({ threadId, action: "undo", expectedTitle });
  expect(await undo("Mine")).toMatchObject({ title: "Mine", locked: true });
  expect(await undo("Mine")).toMatchObject({ title: "Agent", locked: false, suggestion: "Mine", history: ["Native"] });
  expect(await undo("Agent")).toMatchObject({ title: "Native", locked: false, history: [] });
  await expect(undo("Native")).rejects.toThrow("No earlier title");
  expect(titles.live.title).toBe("Native");
});

it("serializes edits, rejects a stale editor, and keeps subsequent proposals", async () => {
  const titles = setup();
  const first = titles.changeTitle({ threadId, action: "manual", expectedTitle: null, title: "First" });
  const stale = titles.changeTitle({ threadId, action: "manual", expectedTitle: null, title: "Second" });
  const proposal = titles.refine({ threadId, title: "Third" });
  await first;
  await expect(stale).rejects.toThrow("title changed");
  expect(await proposal).toMatchObject({ title: "First", locked: true, suggestion: "Third" });
  expect(titles.sdk.callsTo("threads.update")).toHaveLength(1);
});

it.each([true, false])("restores manual edits after a slow native request (event first: %s)", async (eventFirst) => {
  const titles = setup();
  await titles.observe(threadId, null);
  await titles.changeTitle({ threadId, action: "manual", expectedTitle: null, title: "Mine" });
  titles.live.title = "Late";
  if (eventFirst) await titles.observe(threadId, "Late");
  expect(await titles.noteGenerated(threadId, null, "Late")).toMatchObject({
    title: "Mine",
    locked: true,
    suggestion: "Late",
    history: [],
  });
  expect(titles.live.title).toBe("Mine");
  await titles.observe(threadId, "Late");
  expect((await titles.getTitleIndex())[threadId]?.title).toBe("Mine");
});

it("leaves a newer external rename in place when native generation reports late", async () => {
  const titles = setup("Newer");
  await titles.observe(threadId, null);
  expect(await titles.noteGenerated(threadId, null, "Generated")).toMatchObject({ title: "Newer", locked: true });
  expect(titles.sdk.callsTo("threads.update")).toHaveLength(0);
});

it("keeps a stale agent result as a suggestion and bounds old names newest first", async () => {
  const titles = setup("Initial");
  await titles.noteGenerated(threadId, null, "Initial");
  expect(await titles.refine({ threadId, expectedTitle: null, title: "Late" })).toMatchObject({
    title: "Initial",
    suggestion: "Late",
    locked: false,
  });
  for (let i = 0; i < 24; i++) await titles.refine({ threadId, title: String(i) });
  expect((await titles.getTitleIndex())[threadId]?.history).toEqual(
    Array.from({ length: 20 }, (_, i) => String(22 - i)),
  );
});

it("does not commit a failed rename or leave the queue stuck", async () => {
  const titles = setup();
  titles.sdk.stub("threads.update", async () => {
    throw new Error("Offline");
  });
  await expect(titles.changeTitle({ threadId, action: "manual", expectedTitle: null, title: "Lost" })).rejects.toThrow(
    "Offline",
  );
  expect(await titles.getTitleIndex()).toEqual({});
  expect(await titles.refine({ threadId, description: "Still available" })).toMatchObject({
    title: null,
    locked: false,
  });
});

it("keeps the lock and history when generation returns the same name", async () => {
  const titles = setup("Original");
  const manual = await titles.changeTitle({ threadId, action: "manual", expectedTitle: "Original", title: "Mine" });
  expect(await titles.noteGenerated(threadId, "Mine", "Mine")).toEqual(manual);
  expect(titles.live.title).toBe("Mine");
});

it("keeps a manual lock if the pending generator happens to choose the same name", async () => {
  const titles = setup("Original");
  const manual = await titles.changeTitle({ threadId, action: "manual", expectedTitle: "Original", title: "Mine" });
  await titles.observe(threadId, "Mine");
  expect(await titles.noteGenerated(threadId, "Original", "Mine")).toEqual(manual);
  expect(await titles.refine({ threadId, title: "Another" })).toMatchObject({ title: "Mine", locked: true });
});
