import type { z } from "zod";
import type { AuthContext } from "@/auth/context";
import type { DataStore } from "@/data/store";
import type { ToolName } from "@/domain/types";

export interface ToolExecutionContext {
  store: DataStore;
  auth: AuthContext;
}

export interface ToolDefinition {
  name: ToolName;
  description: string;
  argsSchema: z.ZodType;
  /** `never` keeps the registry contravariance-safe; dispatch passes parsed args. */
  handler: (args: never, execution: ToolExecutionContext) => Promise<unknown>;
}

export function defineTool<T extends z.ZodType>(definition: {
  name: ToolName;
  description: string;
  argsSchema: T;
  handler: (
    args: z.output<T>,
    execution: ToolExecutionContext,
  ) => Promise<unknown>;
}): ToolDefinition {
  return {
    name: definition.name,
    description: definition.description,
    argsSchema: definition.argsSchema,
    handler: definition.handler as ToolDefinition["handler"],
  };
}
