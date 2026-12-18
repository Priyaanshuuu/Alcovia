import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/domain/errors";
import { dispatchToolRequest } from "@/http/dispatch";
import { sampleCalls } from "../fixtures/sample-calls";
import { createTempStore, type TempStoreFixture } from "../helpers/temp-store";

let fixture: TempStoreFixture;

beforeEach(async () => {
  fixture = await createTempStore();
});

afterEach(async () => {
  await fixture.cleanup();
});

function post(body: unknown): Request {
  return new Request("http://localhost/tools/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function dispatch(tool: string, body: unknown): Promise<Response> {
  return dispatchToolRequest(tool, post(body), fixture.store);
}

describe("POST /tools/:tool success contract", () => {
  it("returns the exact sample response for every tool", async () => {
    for (const call of sampleCalls) {
      const response = await dispatch(call.tool, call.request);
      const body = await response.json();

      expect(response.status, call.tool).toBe(200);
      expect(body.ok, call.tool).toBe(true);
      expect(body).not.toHaveProperty("error");

      if (call.tool === "search_faqs") {
        // The sample permits additional relevant entries after the first.
        expect(body.data.results[0]).toEqual(
          (call.response.data as { results: unknown[] }).results[0],
        );
      } else {
        expect(body.data, call.tool).toEqual(call.response.data);
      }
    }
  });

  it("sets a JSON content type on success", async () => {
    const response = await dispatch("list_students", sampleCalls[0].request);

    expect(response.headers.get("content-type")).toContain("application/json");
  });
});

describe("POST /tools/:tool error contract", () => {
  it("returns not_found for an unknown tool", async () => {
    const response = await dispatch("unknown_tool", sampleCalls[0].request);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "not_found" }),
    });
  });

  it("returns invalid_request for malformed or empty JSON", async () => {
    for (const body of ["{ not json", ""]) {
      const response = await dispatch("list_students", body);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        ok: false,
        error: {
          code: "invalid_request",
          message: "Request body must be valid JSON.",
        },
      });
    }
  });

  it("returns invalid_request for envelope violations", async () => {
    const valid = sampleCalls[0].request;
    const invalidBodies = [
      { ...valid, caller_id: undefined },
      { ...valid, role: "admin" },
      { ...valid, unexpected: true },
      { ...valid, args: null },
    ];

    for (const body of invalidBodies) {
      const response = await dispatch("list_students", body);
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("invalid_request");
    }
  });

  it("returns invalid_request for tool arg violations", async () => {
    const response = await dispatch("get_roadmap", {
      caller_id: "ST001",
      role: "teen",
      args: { student_id: "ST001", extra: true },
    });

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_request");
  });

  it("returns invalid_request for an unknown caller", async () => {
    const response = await dispatch("list_students", {
      caller_id: "P999",
      role: "parent",
      args: {},
    });

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_request");
  });

  it("returns forbidden for an unauthorized student", async () => {
    const response = await dispatch("get_roadmap", {
      caller_id: "P001",
      role: "parent",
      args: { student_id: "ST002" },
    });

    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("forbidden");
  });

  it("never leaks stack traces, file paths, or internal fields in errors", async () => {
    const response = await dispatch("get_roadmap", {
      caller_id: "P001",
      role: "parent",
      args: { student_id: "ST002" },
    });
    const text = await response.text();

    for (const forbidden of [
      "internal_note",
      "mentor_id",
      "logged_by",
      "phone",
      "at ",
      ".json",
      "AppError",
    ]) {
      expect(text).not.toContain(forbidden);
    }
  });

  it("maps unexpected failures to a safe invalid_request response", async () => {
    const unexpected = new Error("secret internal detail");

    // errorResponse is the shared mapper used by every route.
    const { errorResponse } = await import("@/http/response");
    const response = errorResponse(unexpected);

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body).toEqual({
      ok: false,
      error: {
        code: "invalid_request",
        message: "Request could not be processed.",
      },
    });
    expect(JSON.stringify(body)).not.toContain("secret internal detail");
    expect(new AppError("not_found", "x").status).toBe(404);
  });
});

describe("POST /tools/:tool mutation contract", () => {
  it("makes a reschedule visible to later calls and appends one log line", async () => {
    const reschedule = await dispatch("reschedule_session", {
      caller_id: "P014",
      role: "parent",
      args: { session_id: "S005", new_datetime: "2026-12-28T17:30:00+05:30" },
    });
    expect(reschedule.status).toBe(200);

    const listed = await dispatch("list_sessions", {
      caller_id: "P014",
      role: "parent",
      args: { student_id: "ST014" },
    });
    const body = await listed.json();
    expect(
      body.data.sessions.find((s: { session_id: string }) => s.session_id === "S005")
        .start,
    ).toBe("2026-12-28T17:30:00+05:30");
    expect(await fixture.store.readActionLog()).toHaveLength(1);
  });
});
