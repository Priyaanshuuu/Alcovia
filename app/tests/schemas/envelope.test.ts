import { describe, expect, it } from "vitest";
import { sampleCall } from "../fixtures/sample-calls";
import { envelopeSchema } from "@/schemas/envelope";

describe("envelopeSchema", () => {
  it("accepts every canonical sample request", () => {
    for (const tool of [
      "list_students",
      "get_roadmap",
      "list_sessions",
      "get_progress",
      "search_faqs",
      "reschedule_session",
      "escalate_to_coach",
      "log_feedback",
    ] as const) {
      expect(envelopeSchema.safeParse(sampleCall(tool).request).success).toBe(true);
    }
  });

  it.each(["caller_id", "role", "args"])("rejects a missing %s", (field) => {
    const request = { ...sampleCall("list_students").request };
    delete (request as Record<string, unknown>)[field];

    expect(envelopeSchema.safeParse(request).success).toBe(false);
  });

  it("rejects an unknown top-level field", () => {
    const request = {
      ...sampleCall("list_students").request,
      is_admin: true,
    };

    expect(envelopeSchema.safeParse(request).success).toBe(false);
  });

  it("rejects an unknown role", () => {
    const request = { ...sampleCall("list_students").request, role: "admin" };

    expect(envelopeSchema.safeParse(request).success).toBe(false);
  });

  it("rejects an empty caller_id", () => {
    const request = { ...sampleCall("list_students").request, caller_id: "   " };

    expect(envelopeSchema.safeParse(request).success).toBe(false);
  });

  it.each(["not-an-object", [], null])("rejects args that are %s", (args) => {
    const request = { ...sampleCall("list_students").request, args };

    expect(envelopeSchema.safeParse(request).success).toBe(false);
  });

  it("trims caller_id", () => {
    const request = { ...sampleCall("list_students").request, caller_id: " P001 " };

    expect(envelopeSchema.parse(request).caller_id).toBe("P001");
  });
});
