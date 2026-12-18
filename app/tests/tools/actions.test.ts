import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveCaller } from "@/auth/context";
import type { Role, ToolName } from "@/domain/types";
import { parseArgs } from "@/schemas/parse";
import { getTool } from "@/tools/registry";
import { sampleCall } from "../fixtures/sample-calls";
import { createTempStore, type TempStoreFixture } from "../helpers/temp-store";

let fixture: TempStoreFixture;

beforeEach(async () => {
  fixture = await createTempStore();
});

afterEach(async () => {
  await fixture.cleanup();
});

async function callTool(
  tool: ToolName,
  callerId: string,
  role: Role,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const auth = await resolveCaller(fixture.store, callerId, role);
  const definition = getTool(tool);
  const parsed = parseArgs(definition.argsSchema, args);
  return (await definition.handler(parsed as never, {
    store: fixture.store,
    auth,
  })) as Record<string, unknown>;
}

describe("reschedule_session", () => {
  it("matches the sample, persists the change, and logs one line", async () => {
    const call = sampleCall("reschedule_session");
    const result = await callTool(
      call.tool,
      call.request.caller_id,
      call.request.role,
      call.request.args,
    );

    expect(result).toEqual(call.response.data);

    const start = call.request.args.new_datetime;
    const sessions = await fixture.store.getSessions();
    expect(sessions.find((s) => s.session_id === "S005")?.start).toBe(start);

    const listed = (await callTool("list_sessions", "P014", "parent", {
      student_id: "ST014",
    })) as { sessions: { session_id: string; start: string }[] };
    expect(listed.sessions.find((s) => s.session_id === "S005")?.start).toBe(start);

    const log = await fixture.store.readActionLog();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      timestamp: "2026-12-21T10:00:00+05:30",
      tool: "reschedule_session",
      caller_id: "P014",
      role: "parent",
      args: call.request.args,
      result: { session_id: "S005", student_id: "ST014", start },
    });
  });

  it("rejects a duplicate session ID with needs_clarification", async () => {
    await expect(
      callTool("reschedule_session", "P012", "parent", {
        session_id: "S057",
        new_datetime: "2026-12-28T17:30:00+05:30",
      }),
    ).rejects.toMatchObject({ code: "needs_clarification" });
    expect(await fixture.store.readActionLog()).toEqual([]);
  });

  it("rejects cancelled S009 and past-scheduled S006 as invalid_request", async () => {
    for (const [callerId, sessionId] of [
      ["ST004", "S009"],
      ["ST002", "S006"],
    ] as const) {
      await expect(
        callTool("reschedule_session", callerId, "teen", {
          session_id: sessionId,
          new_datetime: "2026-12-28T17:30:00+05:30",
        }),
      ).rejects.toMatchObject({ code: "invalid_request" });
    }
    expect(await fixture.store.readActionLog()).toEqual([]);
  });

  it("rejects a new datetime in the past as invalid_request", async () => {
    await expect(
      callTool("reschedule_session", "P014", "parent", {
        session_id: "S005",
        new_datetime: "2026-12-01T10:00:00+05:30",
      }),
    ).rejects.toMatchObject({ code: "invalid_request" });
    expect(await fixture.store.readActionLog()).toEqual([]);
  });

  it("rejects a new time overlapping another scheduled session", async () => {
    await expect(
      callTool("reschedule_session", "P014", "parent", {
        session_id: "S005",
        new_datetime: "2026-12-26T18:15:00+05:30",
      }),
    ).rejects.toMatchObject({ code: "invalid_request" });
    expect(await fixture.store.readActionLog()).toEqual([]);
  });

  it("blocks an unauthorized parent from rescheduling S005", async () => {
    await expect(
      callTool("reschedule_session", "P001", "parent", {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00+05:30",
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(await fixture.store.readActionLog()).toEqual([]);
  });

  it("returns not_found for an unknown session", async () => {
    await expect(
      callTool("reschedule_session", "P014", "parent", {
        session_id: "S999",
        new_datetime: "2026-12-28T17:30:00+05:30",
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("escalate_to_coach", () => {
  it("matches the sample, persists the task, and logs one line", async () => {
    const call = sampleCall("escalate_to_coach");
    const result = await callTool(
      call.tool,
      call.request.caller_id,
      call.request.role,
      call.request.args,
    );

    expect(result).toEqual(call.response.data);

    const tasks = await fixture.store.getEscalations();
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      task_id: "T-0001",
      student_id: "ST009",
      coach_id: "C02",
      created_at: "2026-12-21T10:00:00+05:30",
    });

    const log = await fixture.store.readActionLog();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      tool: "escalate_to_coach",
      caller_id: "P009",
      role: "parent",
      result: { task_id: "T-0001", student_id: "ST009", coach_id: "C02" },
    });
  });

  it("derives the coach from the student and never accepts a caller-supplied coach_id", async () => {
    const result = (await callTool("escalate_to_coach", "P009", "parent", {
      student_id: "ST009",
      reason: "mentor_change",
      summary: "Requested a different mentor.",
    })) as { task: { coach_id: string } };

    expect(result.task.coach_id).toBe("C02");

    await expect(
      callTool("escalate_to_coach", "P009", "parent", {
        student_id: "ST009",
        reason: "mentor_change",
        summary: "Requested a different mentor.",
        coach_id: "C01",
      }),
    ).rejects.toMatchObject({ code: "invalid_request" });
    expect(await fixture.store.getEscalations()).toHaveLength(1);
  });

  it("generates a new unique ID for a second escalation", async () => {
    const args = {
      student_id: "ST009",
      reason: "mentor_change",
      summary: "Follow-up request.",
    };
    await callTool("escalate_to_coach", "P009", "parent", args);
    const second = (await callTool("escalate_to_coach", "P009", "parent", args)) as {
      task: { task_id: string };
    };

    expect(second.task.task_id).toBe("T-0002");
    expect(await fixture.store.getEscalations()).toHaveLength(2);
    expect(await fixture.store.readActionLog()).toHaveLength(2);
  });

  it("rejects unauthorized or missing students without appending", async () => {
    await expect(
      callTool("escalate_to_coach", "P001", "parent", {
        student_id: "ST002",
        reason: "mentor_change",
        summary: "Not allowed.",
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      callTool("escalate_to_coach", "P001", "parent", {
        student_id: "ST999",
        reason: "mentor_change",
        summary: "Missing.",
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(await fixture.store.readActionLog()).toEqual([]);
  });
});

describe("log_feedback", () => {
  it("matches the sample, persists the item, and logs one line", async () => {
    const call = sampleCall("log_feedback");
    const result = await callTool(
      call.tool,
      call.request.caller_id,
      call.request.role,
      call.request.args,
    );

    expect(result).toEqual(call.response.data);

    const items = await fixture.store.getFeedback();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      feedback_id: "FB-0001",
      student_id: "ST010",
      created_at: "2026-12-21T10:00:00+05:30",
    });

    const log = await fixture.store.readActionLog();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      tool: "log_feedback",
      caller_id: "ST010",
      role: "teen",
      result: { feedback_id: "FB-0001", student_id: "ST010" },
    });
  });

  it("generates a new unique ID for a second feedback item", async () => {
    const args = { student_id: "ST010", text: "Second comment." };
    await callTool("log_feedback", "ST010", "teen", args);
    const second = (await callTool("log_feedback", "ST010", "teen", args)) as {
      feedback: { feedback_id: string };
    };

    expect(second.feedback.feedback_id).toBe("FB-0002");
    expect(await fixture.store.getFeedback()).toHaveLength(2);
  });

  it("rejects unauthorized or missing students without appending", async () => {
    await expect(
      callTool("log_feedback", "ST001", "teen", {
        student_id: "ST002",
        text: "Not allowed.",
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      callTool("log_feedback", "ST001", "teen", {
        student_id: "ST999",
        text: "Missing.",
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(await fixture.store.readActionLog()).toEqual([]);
  });
});

describe("reset after actions", () => {
  it("restores originals, clears the action log and runtime stores", async () => {
    await callTool("reschedule_session", "P014", "parent", {
      session_id: "S005",
      new_datetime: "2026-12-28T17:30:00+05:30",
    });
    await callTool("escalate_to_coach", "P009", "parent", {
      student_id: "ST009",
      reason: "mentor_change",
      summary: "Requested a different mentor.",
    });
    await callTool("log_feedback", "ST010", "teen", {
      student_id: "ST010",
      text: "Feedback.",
    });

    await fixture.store.reset();

    const sessions = await fixture.store.getSessions();
    expect(sessions.find((s) => s.session_id === "S005")?.start).toBe(
      "2026-12-29T16:30:00+05:30",
    );
    expect(await fixture.store.getEscalations()).toEqual([]);
    expect(await fixture.store.getFeedback()).toEqual([]);
    expect(await fixture.store.readActionLog()).toEqual([]);
  });
});
