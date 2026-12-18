import type { DataStore } from "@/data/store";
import type { Role, ToolName } from "@/domain/types";
import { currentTime } from "./clock";

export interface ActionLogInput {
  tool: ToolName;
  callerId: string;
  role: Role;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

/**
 * Append one complete JSON object per successful action. The timestamp comes
 * only from meta.json, keeping the log deterministic and resettable.
 */
export async function appendActionLog(
  store: DataStore,
  input: ActionLogInput,
): Promise<void> {
  await store.appendAction({
    timestamp: await currentTime(store),
    tool: input.tool,
    caller_id: input.callerId,
    role: input.role,
    args: input.args,
    result: input.result,
  });
}
