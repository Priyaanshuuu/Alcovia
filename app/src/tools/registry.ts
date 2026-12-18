import { notFound } from "@/domain/errors";
import { TOOL_NAMES, type ToolName } from "@/domain/types";
import { toolDefinitions } from "./definitions";
import type { ToolDefinition } from "./types";

const byName = new Map<ToolName, ToolDefinition>(
  toolDefinitions.map((tool) => [tool.name, tool]),
);

export function isToolName(value: string): value is ToolName {
  return (TOOL_NAMES as readonly string[]).includes(value);
}

export function hasTool(name: string): boolean {
  return byName.has(name as ToolName);
}

export function getTool(name: string): ToolDefinition {
  const tool = byName.get(name as ToolName);
  if (!tool) {
    throw notFound("Unknown tool.");
  }
  return tool;
}

export function listTools(): ToolDefinition[] {
  return [...toolDefinitions];
}
