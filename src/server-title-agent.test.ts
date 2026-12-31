import {
  createFakePluginHost,
  makePluginAgentConfigurationContext,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import { expect, it } from "vitest";
import plugin from "./server";

it.each([
  { label: "hidden workflow root", pluginId: "workflows", parentThreadId: null, tools: [] },
  { label: "hidden side chat", pluginId: "side-chat", parentThreadId: null, tools: [] },
  { label: "visible root", pluginId: null, parentThreadId: null, tools: ["set_thread_title"] },
  { label: "dictated root", pluginId: "phone-dictation", parentThreadId: null, tools: ["set_thread_title"] },
  { label: "automated root", pluginId: "automations", parentThreadId: null, tools: ["set_thread_title"] },
  { label: "child", pluginId: null, parentThreadId: "parent", tools: [] },
])("selects title tools for a $label", async ({ pluginId, parentThreadId, tools }) => {
  const { bb, harness } = createFakePluginHost({ pluginId: "bb-sidebar" });
  try {
    await plugin(bb);
    const context = makePluginAgentConfigurationContext({
      thread: { parentThreadId },
      origin: { pluginId, kind: pluginId === "side-chat" ? "fork" : null },
    });
    const config = await harness.behavior.resolveAgentConfiguration(context);
    expect(config.tools.map((tool) => tool.name)).toEqual(tools);
  } finally {
    await harness.lifecycle.dispose();
  }
});

it("keeps a user's name across agent updates and releases the title on explicit unlock", async () => {
  const { bb, harness } = createFakePluginHost({ pluginId: "bb-sidebar" });
  const threadId = "title-test";
  const sdk = harness.inspection.sdk;
  let title: string | null = null;
  const get = () => makeThreadResponse({ id: threadId, title, visibility: "visible" });
  sdk.stub("threads.get", async () => get());
  sdk.stub("threads.update", async (input: { title?: string | null }) => {
    title = input.title ?? null;
    return get();
  });
  try {
    await plugin(bb);
    const call = (name: string) =>
      harness.behavior.callAgentTool(
        "set_thread_title",
        { title: name, description: "Sidebar metadata", activity: "Testing" },
        { threadId },
      );
    await harness.behavior.emitThreadEvent("thread.created", { thread: get() });
    title = "Native";
    await call("Agent");
    expect(title).toBe("Agent");
    await harness.behavior.callRpc("changeTitle", {
      threadId,
      action: "manual",
      expectedTitle: title,
      title: "Chosen",
    });
    await call("Proposal");
    expect(title).toBe("Chosen");
    await expect(harness.behavior.callRpc("getTitleIndex", {})).resolves.toMatchObject({
      [threadId]: {
        title: "Chosen",
        locked: true,
        suggestion: "Proposal",
        description: "Sidebar metadata",
        activity: "Testing",
        history: ["Agent", "Native"],
      },
    });
    await harness.behavior.callRpc("changeTitle", { threadId, action: "unlock", expectedTitle: title });
    await call("New");
    expect(title).toBe("New");
    await harness.behavior.emitThreadEvent("thread.deleted", { thread: get() });
    await expect(harness.behavior.callRpc("getTitleIndex", {})).resolves.toEqual({});
  } finally {
    await harness.lifecycle.dispose();
  }
});
