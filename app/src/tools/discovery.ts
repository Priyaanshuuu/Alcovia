import { z } from "zod";
import type { ToolName } from "@/domain/types";
import { listTools } from "./registry";

export interface ToolDiscoveryEntry {
  name: ToolName;
  description: string;
  args_schema: Record<string, unknown>;
}

function toArgsSchema(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
  // Keep the contract's draft-agnostic subset (no $schema metadata).
  delete jsonSchema.$schema;
  // Zod omits `required` when empty; the discovery contract always includes it.
  if (jsonSchema.type === "object" && !("required" in jsonSchema)) {
    jsonSchema.required = [];
  }
  return jsonSchema;
}

/** Model-facing tool catalog returned by GET /tools. */
export function listToolDefinitions(): ToolDiscoveryEntry[] {
  return listTools().map((tool) => ({
    name: tool.name,
    description: tool.description,
    args_schema: toArgsSchema(tool.argsSchema),
  }));
}
