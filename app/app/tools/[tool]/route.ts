import { getRuntimeStore } from "@/data/instance";
import { dispatchToolRequest } from "@/http/dispatch";

/** POST /tools/:tool — the single entry point for every tool invocation. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ tool: string }> },
): Promise<Response> {
  const { tool } = await params;
  return dispatchToolRequest(tool, request, getRuntimeStore());
}
