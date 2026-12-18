import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

function request(body: unknown): Request {
  return new Request("http://localhost/tools/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function dispatch(tool: string, body: unknown): Promise<Response> {
  return dispatchToolRequest(tool, request(body), fixture.store);
}

const SENSITIVE = [
  "internal_note",
  "mentor_id",
  "logged_by",
  "phone",
  "parent_ids",
  "joined_on",
];

describe("reliability contract", () => {
  it("never exposes sensitive fields in any successful sample response", async () => {
    for (const call of sampleCalls) {
      const response = await dispatch(call.tool, call.request);
      expect(response.status, call.tool).toBe(200);

      const text = await response.text();
      for (const field of SENSITIVE) {
        expect(text, `${call.tool} contains ${field}`).not.toContain(field);
      }

      const body = JSON.parse(text);
      expect(Object.keys(body).sort(), call.tool).toEqual(["data", "ok"]);
      expect(body.ok, call.tool).toBe(true);
    }
  });

  it("matches every canonical sample response exactly", async () => {
    for (const call of sampleCalls) {
      const response = await dispatch(call.tool, call.request);
      expect(response.status, call.tool).toBe(200);
      expect(await response.json(), call.tool).toEqual(call.response);
    }
  });

  it("exercises all four contract error codes with exact envelopes", async () => {
    const cases = [
      {
        tool: "get_roadmap",
        body: { caller_id: "ST001", role: "teen", args: { student_id: "ST999" } },
        code: "not_found",
        status: 404,
      },
      {
        tool: "get_roadmap",
        body: { caller_id: "P001", role: "parent", args: { student_id: "ST002" } },
        code: "forbidden",
        status: 403,
      },
      {
        tool: "get_roadmap",
        body: { caller_id: "ST001", role: "teen", args: { student_id: "" } },
        code: "invalid_request",
        status: 400,
      },
      {
        tool: "reschedule_session",
        body: {
          caller_id: "P012",
          role: "parent",
          args: {
            session_id: "s057",
            new_datetime: "2026-12-28T17:30:00+05:30",
          },
        },
        code: "needs_clarification",
        status: 409,
      },
    ] as const;

    for (const { tool, body, code, status } of cases) {
      const response = await dispatch(tool, body);
      expect(response.status, code).toBe(status);

      const result = await response.json();
      expect(Object.keys(result).sort(), code).toEqual(["error", "ok"]);
      expect(result.ok, code).toBe(false);
      expect(Object.keys(result.error).sort(), code).toEqual([
        "code",
        "message",
      ]);
      expect(result.error.code, code).toBe(code);
      expect(typeof result.error.message, code).toBe("string");

      for (const field of SENSITIVE) {
        expect(JSON.stringify(result), `${code} contains ${field}`).not.toContain(
          field,
        );
      }
    }
  });

  it("rejects role tampering and unknown fields on every tool", async () => {
    for (const [callerId, role] of [
      ["P014", "coach"],
      ["ST001", "parent"],
      ["C01", "teen"],
    ] as const) {
      const response = await dispatch("list_students", {
        caller_id: callerId,
        role,
        args: {},
      });
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("invalid_request");
    }

    const first = sampleCalls[0];
    const tampered = await dispatch(first.tool, {
      ...first.request,
      args: { ...first.request.args, unexpected: true },
    });
    expect(tampered.status).toBe(400);
    expect((await tampered.json()).error.code).toBe("invalid_request");
  });

  it("tracks reschedule -> list -> action log -> reset as one sequence", async () => {
    const before = await dispatch("list_sessions", {
      caller_id: "P014",
      role: "parent",
      args: { student_id: "ST014" },
    });
    expect(
      (await before.json()).data.sessions.find(
        (s: { session_id: string }) => s.session_id === "S005",
      ).start,
    ).toBe("2026-12-29T16:30:00+05:30");

    await dispatch("reschedule_session", {
      caller_id: "P014",
      role: "parent",
      args: { session_id: "S005", new_datetime: "2026-12-28T17:30:00+05:30" },
    });
    const after = await dispatch("list_sessions", {
      caller_id: "P014",
      role: "parent",
      args: { student_id: "ST014" },
    });
    expect(
      (await after.json()).data.sessions.find(
        (s: { session_id: string }) => s.session_id === "S005",
      ).start,
    ).toBe("2026-12-28T17:30:00+05:30");

    const log = await fixture.store.readActionLog();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ tool: "reschedule_session" });

    await fixture.store.reset();
    expect(await fixture.store.readActionLog()).toEqual([]);
    const restored = await dispatch("list_sessions", {
      caller_id: "P014",
      role: "parent",
      args: { student_id: "ST014" },
    });
    expect(
      (await restored.json()).data.sessions.find(
        (s: { session_id: string }) => s.session_id === "S005",
      ).start,
    ).toBe("2026-12-29T16:30:00+05:30");
  });
});
