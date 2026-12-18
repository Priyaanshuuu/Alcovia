import { getRuntimeStore } from "@/data/instance";
import { errorResponse, ok } from "@/http/response";

/**
 * POST /reset — restore supplied datasets and clear runtime actions.
 * The body is intentionally ignored; reset is deterministic and unauthenticated
 * for the test harness (documented assumption).
 */
export async function POST(): Promise<Response> {
  try {
    await getRuntimeStore().reset();
    return Response.json(ok({ reset: true }));
  } catch (error) {
    return errorResponse(error);
  }
}
