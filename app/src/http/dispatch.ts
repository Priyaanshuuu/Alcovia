import { resolveCaller } from "@/auth/context";
import type { DataStore } from "@/data/store";
import { invalidRequest } from "@/domain/errors";
import { errorResponse, ok } from "@/http/response";
import { parseArgs, parseEnvelope } from "@/schemas/parse";
import { getTool } from "@/tools/registry";

/**
 * Full HTTP pipeline for POST /tools/:tool:
 * JSON -> envelope -> tool -> args -> caller/auth -> execute -> envelope.
 */
export async function dispatchToolRequest(
  toolName: string,
  request: Request,
  store: DataStore,
): Promise<Response> {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw invalidRequest("Request body must be valid JSON.");
    }

    const envelope = parseEnvelope(body);
    const tool = getTool(toolName);
    const args = parseArgs(tool.argsSchema, envelope.args);
    const auth = await resolveCaller(store, envelope.caller_id, envelope.role);
    const data = await tool.handler(args as never, { store, auth });

    return Response.json(ok(data));
  } catch (error) {
    return errorResponse(error);
  }
}
