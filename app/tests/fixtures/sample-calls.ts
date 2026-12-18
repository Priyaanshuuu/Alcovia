import { readFileSync } from "node:fs";
import path from "node:path";
import { ORIGINAL_DATA_DIR } from "@/data/paths";
import type { Role, ToolName } from "@/domain/types";

export interface SampleCall {
  tool: ToolName;
  request: {
    caller_id: string;
    role: Role;
    args: Record<string, unknown>;
  };
  response: {
    ok: boolean;
    data?: unknown;
    error?: { code: string; message: string };
  };
  note?: string;
}

const raw = readFileSync(
  path.join(ORIGINAL_DATA_DIR, "sample_calls.json"),
  "utf8",
);

export const sampleCalls = JSON.parse(raw) as SampleCall[];

export function sampleCall(tool: ToolName): SampleCall {
  const call = sampleCalls.find((entry) => entry.tool === tool);
  if (!call) {
    throw new Error(`No sample call for ${tool}`);
  }
  return call;
}
