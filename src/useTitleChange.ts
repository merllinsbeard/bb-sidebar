import { useRpc } from "@get-bb/plugin-sdk/app";
import type { bbSidebarRpcContract } from "./contract";
import { errorDetail, toast } from "./lib/toast";

type Change = { action: "manual"; title: string } | { action: "undo" | "unlock" };

export function useTitleChange(threadId: string, expectedTitle: string | null) {
  const rpc = useRpc<typeof bbSidebarRpcContract>();
  async function change(input: Change, expected = expectedTitle): Promise<void> {
    try {
      const result = await rpc.call("changeTitle", { threadId, expectedTitle: expected, ...input });
      if (input.action === "manual") {
        toast.success("Title saved and protected", {
          action: result.history.length
            ? { label: "Undo", onClick: () => void change({ action: "undo" }, result.title) }
            : undefined,
        });
      } else if (input.action === "unlock") {
        toast.success("The agent can update this title again");
      } else {
        toast.success(result.title === expected ? "Title protection restored" : "Title restored");
      }
    } catch (error) {
      toast.error("Failed to update thread", { description: errorDetail(error) });
    }
  }
  return change;
}
