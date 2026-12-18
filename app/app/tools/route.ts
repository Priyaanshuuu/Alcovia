import { ok } from "@/http/response";
import { listToolDefinitions } from "@/tools/discovery";

/** Model-facing tool discovery. Returns exactly the 8 required tools. */
export async function GET() {
  return Response.json(ok({ tools: listToolDefinitions() }));
}
