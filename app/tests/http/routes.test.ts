import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setRuntimeStore } from "@/data/instance";
import * as toolRoute from "../../app/tools/[tool]/route";
import { POST as resetPost } from "../../app/reset/route";
import { createTempStore, type TempStoreFixture } from "../helpers/temp-store";

let fixture: TempStoreFixture;

beforeEach(async () => {
  fixture = await createTempStore();
  setRuntimeStore(fixture.store);
});

afterEach(async () => {
  setRuntimeStore(null);
  await fixture.cleanup();
});

function request(body: unknown): Request {
  return new Request("http://localhost/tools/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function invoke(tool: string, body: unknown): Promise<Response> {
  return toolRoute.POST(request(body), {
    params: Promise.resolve({ tool }),
  });
}

describe("POST /tools/[tool] route", () => {
  it("executes a sample call through Next.js params", async () => {
    const response = await invoke("get_roadmap", {
      caller_id: "ST001",
      role: "teen",
      args: { student_id: "ST001" },
    });

    expect(response.status).toBe(200);
    expect((await response.json()).data.student_id).toBe("ST001");
  });

  it("returns not_found for an unknown tool", async () => {
    const response = await invoke("unknown_tool", {
      caller_id: "ST001",
      role: "teen",
      args: {},
    });

    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("not_found");
  });

  it("returns invalid_request for malformed JSON", async () => {
    const badRequest = new Request("http://localhost/tools/list_students", {
      method: "POST",
      body: "{broken",
    });
    const response = await toolRoute.POST(badRequest, {
      params: Promise.resolve({ tool: "list_students" }),
    });

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_request");
  });

  it("does not export GET (Next.js answers unsupported methods with 405)", () => {
    expect(toolRoute).not.toHaveProperty("GET");
  });
});

describe("POST /reset route", () => {
  it("restores originals and clears the action log after actions", async () => {
    await invoke("reschedule_session", {
      caller_id: "P014",
      role: "parent",
      args: { session_id: "S005", new_datetime: "2026-12-28T17:30:00+05:30" },
    });
    await invoke("log_feedback", {
      caller_id: "ST010",
      role: "teen",
      args: { student_id: "ST010", text: "Feedback." },
    });

    const response = await resetPost();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, data: { reset: true } });

    const sessions = await fixture.store.getSessions();
    expect(sessions.find((s) => s.session_id === "S005")?.start).toBe(
      "2026-12-29T16:30:00+05:30",
    );
    expect(await fixture.store.getFeedback()).toEqual([]);
    expect(await fixture.store.readActionLog()).toEqual([]);
  });

  it("ignores a supplied body safely", async () => {
    const withBody = resetPost as unknown as (request: Request) => Promise<Response>;
    const response = await withBody(request({ anything: true }));

    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ reset: true });
  });
});
