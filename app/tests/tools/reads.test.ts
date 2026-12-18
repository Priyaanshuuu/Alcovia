import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveCaller } from "@/auth/context";
import type { DataStore } from "@/data/store";
import type { Role, ToolName } from "@/domain/types";
import { parseArgs } from "@/schemas/parse";
import { getTool } from "@/tools/registry";
import { listStudentsHandler } from "@/tools/handlers/reads";
import { sampleCall } from "../fixtures/sample-calls";
import { createTempStore, type TempStoreFixture } from "../helpers/temp-store";

let fixture: TempStoreFixture;

beforeEach(async () => {
  fixture = await createTempStore();
});

afterEach(async () => {
  await fixture.cleanup();
});

/** Exercise the real registry handler after envelope-equivalent validation. */
async function callTool(
  tool: ToolName,
  callerId: string,
  role: Role,
  args: Record<string, unknown>,
): Promise<unknown> {
  const auth = await resolveCaller(fixture.store, callerId, role);
  const definition = getTool(tool);
  const parsed = parseArgs(definition.argsSchema, args);
  return definition.handler(parsed as never, { store: fixture.store, auth });
}

async function ids(tool: ToolName, callerId: string, role: Role, args: Record<string, unknown>) {
  const result = (await callTool(tool, callerId, role, args)) as {
    students: { student_id: string }[];
  };
  return result.students.map((student) => student.student_id);
}

describe("sample read calls", () => {
  it("list_students matches the canonical sample response", async () => {
    const call = sampleCall("list_students");

    expect(
      await callTool(
        call.tool,
        call.request.caller_id,
        call.request.role,
        call.request.args,
      ),
    ).toEqual(call.response.data);
  });

  it("get_roadmap matches the canonical sample response", async () => {
    const call = sampleCall("get_roadmap");

    expect(
      await callTool(
        call.tool,
        call.request.caller_id,
        call.request.role,
        call.request.args,
      ),
    ).toEqual(call.response.data);
  });

  it("list_sessions matches the canonical sample response", async () => {
    const call = sampleCall("list_sessions");

    expect(
      await callTool(
        call.tool,
        call.request.caller_id,
        call.request.role,
        call.request.args,
      ),
    ).toEqual(call.response.data);
  });

  it("get_progress matches the canonical sample response", async () => {
    const call = sampleCall("get_progress");

    expect(
      await callTool(
        call.tool,
        call.request.caller_id,
        call.request.role,
        call.request.args,
      ),
    ).toEqual(call.response.data);
  });
});

describe("list_students access and filtering", () => {
  it("returns only the teen's own record", async () => {
    expect(await ids("list_students", "ST001", "teen", {})).toEqual(["ST001"]);
  });

  it("returns both children for P004", async () => {
    expect(await ids("list_students", "P004", "parent", {})).toEqual([
      "ST005",
      "ST006",
    ]);
  });

  it("returns ST008 for both parents P006 and P007", async () => {
    expect(await ids("list_students", "P006", "parent", {})).toEqual(["ST008"]);
    expect(await ids("list_students", "P007", "parent", {})).toEqual(["ST008"]);
  });

  it("includes paused ST013 and roadmap-less ST015 for coach C03", async () => {
    const result = (await callTool("list_students", "C03", "coach", {})) as {
      students: { student_id: string; status: string }[];
    };

    expect(result.students.map((s) => s.student_id)).toEqual([
      "ST004",
      "ST007",
      "ST010",
      "ST013",
      "ST015",
    ]);
    expect(result.students.find((s) => s.student_id === "ST013")?.status).toBe(
      "paused",
    );
  });

  it("matches the spaced/lowercased ST011 name case-insensitively", async () => {
    for (const name of ["Aarav", "aarav khanna", "  AARAV   KHANNA  "]) {
      expect(await ids("list_students", "P011", "parent", { name })).toEqual([
        "ST011",
      ]);
    }
  });

  it("returns an empty list when no accessible name matches", async () => {
    const result = (await callTool("list_students", "P001", "parent", {
      name: "Nobody Here",
    })) as { students: unknown[] };

    expect(result.students).toEqual([]);
  });

  it("never returns private student fields", async () => {
    const result = (await callTool("list_students", "P001", "parent", {})) as {
      students: Record<string, unknown>[];
    };

    expect(Object.keys(result.students[0]).sort()).toEqual([
      "coach_id",
      "grade",
      "name",
      "status",
      "student_id",
    ]);
  });
});

describe("get_roadmap authorization and edge cases", () => {
  it("returns a paused student's existing roadmap", async () => {
    const result = (await callTool("get_roadmap", "ST013", "teen", {
      student_id: "ST013",
    })) as { student_id: string };

    expect(result.student_id).toBe("ST013");
    expect(result).toHaveProperty("goals");
  });

  it("returns not_found for ST015 from all authorized caller types", async () => {
    for (const [callerId, role] of [
      ["ST015", "teen"],
      ["P015", "parent"],
      ["C03", "coach"],
    ] as const) {
      await expect(
        callTool("get_roadmap", callerId, role, { student_id: "ST015" }),
      ).rejects.toMatchObject({
        code: "not_found",
        message: "Roadmap not found for this student.",
      });
    }
  });

  it("matches student IDs case-insensitively", async () => {
    const result = (await callTool("get_roadmap", "P003", "parent", {
      student_id: "st003",
    })) as { student_id: string };

    expect(result.student_id).toBe("ST003");
  });

  it("returns forbidden for an existing but unrelated student", async () => {
    await expect(
      callTool("get_roadmap", "P001", "parent", { student_id: "ST002" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      callTool("get_roadmap", "ST001", "teen", { student_id: "ST002" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      callTool("get_roadmap", "C01", "coach", { student_id: "ST003" }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("returns not_found for a missing student", async () => {
    await expect(
      callTool("get_roadmap", "P001", "parent", { student_id: "ST999" }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("list_sessions classification and projection", () => {
  it("excludes past-but-scheduled S006 from upcoming and includes it in past", async () => {
    const upcoming = (await callTool("list_sessions", "ST002", "teen", {
      student_id: "ST002",
      status: "upcoming",
    })) as { sessions: { session_id: string }[] };
    const past = (await callTool("list_sessions", "ST002", "teen", {
      student_id: "ST002",
      status: "past",
    })) as { sessions: { session_id: string }[] };

    expect(upcoming.sessions.map((s) => s.session_id)).not.toContain("S006");
    expect(past.sessions.map((s) => s.session_id)).toContain("S006");
  });

  it("excludes future-cancelled S009 from upcoming but keeps it in all", async () => {
    const upcoming = (await callTool("list_sessions", "ST004", "teen", {
      student_id: "ST004",
      status: "upcoming",
    })) as { sessions: { session_id: string }[] };
    const all = (await callTool("list_sessions", "ST004", "teen", {
      student_id: "ST004",
    })) as { sessions: { session_id: string; status: string }[] };

    expect(upcoming.sessions.map((s) => s.session_id)).not.toContain("S009");
    expect(all.sessions.find((s) => s.session_id === "S009")?.status).toBe(
      "cancelled",
    );
  });

  it("returns duplicate S057 rows without crashing", async () => {
    const result = (await callTool("list_sessions", "P012", "parent", {
      student_id: "ST012",
    })) as { sessions: { session_id: string }[] };

    expect(result.sessions.filter((s) => s.session_id === "S057")).toHaveLength(2);
  });

  it("sorts sessions by start ascending and hides internal fields", async () => {
    const result = (await callTool("list_sessions", "ST001", "teen", {
      student_id: "ST001",
    })) as { sessions: Record<string, unknown>[] };

    const starts = result.sessions.map((s) => s.start as string);
    expect([...starts].sort()).toEqual(starts);
    for (const session of result.sessions) {
      expect(session).not.toHaveProperty("internal_note");
      expect(session).not.toHaveProperty("mentor_id");
      expect(session).not.toHaveProperty("summary_for_family");
      expect(Object.keys(session).sort()).toEqual([
        "duration_min",
        "mentor_name",
        "session_id",
        "start",
        "status",
        "student_id",
        "summary",
        "type",
      ]);
    }
  });

  it("returns ST015's scheduled session (only roadmap/logs are missing)", async () => {
    const result = (await callTool("list_sessions", "ST015", "teen", {
      student_id: "ST015",
    })) as { sessions: { session_id: string; status: string }[] };

    expect(result.sessions).toHaveLength(1);
    expect(result.sessions[0]).toMatchObject({
      session_id: "S068",
      status: "scheduled",
    });
  });

  it("rejects unauthorized and missing students", async () => {
    await expect(
      callTool("list_sessions", "P001", "parent", { student_id: "ST002" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      callTool("list_sessions", "P001", "parent", { student_id: "ST999" }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("get_progress date handling and projection", () => {
  it("includes lowercase-st003 log L010 for ST003", async () => {
    const result = (await callTool("get_progress", "P003", "parent", {
      student_id: "ST003",
    })) as { entries: { log_id: string; student_id: string }[] };

    const l010 = result.entries.find((entry) => entry.log_id === "L010");
    expect(l010).toBeDefined();
    expect(l010!.student_id).toBe("st003");
  });

  it("returns empty entries for ST015", async () => {
    const result = (await callTool("get_progress", "ST015", "teen", {
      student_id: "ST015",
    })) as { entries: unknown[] };

    expect(result.entries).toEqual([]);
  });

  it("supports from-only and to-only inclusive filters", async () => {
    const fromOnly = (await callTool("get_progress", "P003", "parent", {
      student_id: "ST003",
      from: "2026-11-06",
    })) as { entries: { date: string }[] };
    const toOnly = (await callTool("get_progress", "P003", "parent", {
      student_id: "ST003",
      to: "2026-11-06",
    })) as { entries: { date: string }[] };

    expect(fromOnly.entries.every((entry) => entry.date >= "2026-11-06")).toBe(
      true,
    );
    expect(fromOnly.entries.some((entry) => entry.date === "2026-11-06")).toBe(
      true,
    );
    expect(toOnly.entries.every((entry) => entry.date <= "2026-11-06")).toBe(true);
    expect(toOnly.entries.some((entry) => entry.date === "2026-11-06")).toBe(true);
  });

  it("sorts by date then log_id and hides logged_by", async () => {
    const result = (await callTool("get_progress", "P003", "parent", {
      student_id: "ST003",
    })) as { entries: Record<string, unknown>[] };

    const keys = result.entries.map((e) => `${e.date}:${e.log_id}`);
    expect([...keys].sort()).toEqual(keys);
    for (const entry of result.entries) {
      expect(entry).not.toHaveProperty("logged_by");
    }
  });

  it("rejects a reversed date range as invalid_request", async () => {
    await expect(
      callTool("get_progress", "P003", "parent", {
        student_id: "ST003",
        from: "2026-12-01",
        to: "2026-11-01",
      }),
    ).rejects.toMatchObject({ code: "invalid_request" });
  });

  it("rejects unauthorized and missing students", async () => {
    await expect(
      callTool("get_progress", "P001", "parent", { student_id: "ST002" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      callTool("get_progress", "P001", "parent", { student_id: "ST999" }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("read handler edge rules", () => {
  it("sorts listed students by canonical ID even when storage is unordered", async () => {
    const auth = await resolveCaller(fixture.store, "P004", "parent");
    const students = await fixture.store.getStudents();
    const reversed = {
      ...fixture.store,
      getStudents: async () => [...students].reverse(),
    } as DataStore;

    const result = await listStudentsHandler({}, { auth, store: reversed });

    expect(result.students.map((student) => student.student_id)).toEqual([
      "ST005",
      "ST006",
    ]);
  });

  it("treats a session starting exactly at meta.now as past, not upcoming", async () => {
    const sessions = await fixture.store.getSessions();
    await fixture.store.saveSessions(
      sessions.map((session) =>
        session.session_id === "S005"
          ? { ...session, start: "2026-12-21T10:00:00+05:30" }
          : session,
      ),
    );

    const upcoming = (await callTool("list_sessions", "P014", "parent", {
      student_id: "ST014",
      status: "upcoming",
    })) as { sessions: { session_id: string }[] };
    expect(upcoming.sessions.map((session) => session.session_id)).not.toContain(
      "S005",
    );

    const past = (await callTool("list_sessions", "P014", "parent", {
      student_id: "ST014",
      status: "past",
    })) as { sessions: { session_id: string }[] };
    expect(past.sessions.map((session) => session.session_id)).toContain("S005");
  });

  it("excludes future sessions from the past filter", async () => {
    const result = (await callTool("list_sessions", "ST004", "teen", {
      student_id: "ST004",
      status: "past",
    })) as { sessions: { session_id: string }[] };

    expect(result.sessions.map((session) => session.session_id)).not.toContain(
      "S009",
    );
  });
});
