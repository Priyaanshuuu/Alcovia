import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ORIGINAL_DATA_DIR } from "@/data/paths";
import { createDataStore } from "@/data/store";
import type { ActionLogEntry, Session } from "@/domain/types";
import { currentTime, currentTimeMs } from "@/services/clock";
import { createTempStore, type TempStoreFixture } from "../helpers/temp-store";

let fixture: TempStoreFixture;

beforeEach(async () => {
  fixture = await createTempStore();
});

afterEach(async () => {
  await fixture.cleanup();
});

const originalS005Start = "2026-12-29T16:30:00+05:30";

function s005(sessions: Session[]): Session | undefined {
  return sessions.find((session) => session.session_id === "S005");
}

describe("initialization", () => {
  it("copies every supplied dataset into the runtime directory", async () => {
    await fixture.store.getStudents();
    const files = await readFile(
      path.join(fixture.directory, ".runtime-data", "students.json"),
      "utf8",
    );

    expect(JSON.parse(files)).toHaveLength(15);
  });

  it("creates missing parent directories for a nested runtime path", async () => {
    const store = createDataStore({
      runtimeDir: path.join(fixture.directory, "deep", "nested", ".runtime-data"),
      actionLogPath: path.join(fixture.directory, "deep", "logs", "actions.jsonl"),
    });

    await expect(store.getStudents()).resolves.toHaveLength(15);
  });

  it("copies sample_calls.json as well", async () => {
    await fixture.store.getMeta();
    const raw = await readFile(
      path.join(fixture.directory, ".runtime-data", "sample_calls.json"),
      "utf8",
    );

    expect(JSON.parse(raw)).toBeDefined();
  });

  it("initializes runtime stores as empty arrays", async () => {
    expect(await fixture.store.getEscalations()).toEqual([]);
    expect(await fixture.store.getFeedback()).toEqual([]);
  });

  it("creates an empty action log", async () => {
    expect(await fixture.store.readActionLog()).toEqual([]);
  });
});

describe("reads", () => {
  it("returns the supplied meta unchanged", async () => {
    const meta = await fixture.store.getMeta();

    expect(meta.now).toBe("2026-12-21T10:00:00+05:30");
    expect(meta.timezone).toBe("Asia/Kolkata");
  });

  it("getNow uses meta.now, not the system clock", async () => {
    expect(await fixture.store.getNow()).toBe("2026-12-21T10:00:00+05:30");
    expect(await currentTime(fixture.store)).toBe("2026-12-21T10:00:00+05:30");
    expect(await currentTimeMs(fixture.store)).toBe(
      Date.parse("2026-12-21T10:00:00+05:30"),
    );
  });

  it("serves repeated reads from the cache", async () => {
    const first = await fixture.store.getStudents();
    const runtimeFile = path.join(fixture.directory, ".runtime-data", "students.json");
    await writeFile(runtimeFile, "[]", "utf8");

    await expect(fixture.store.getStudents()).resolves.toEqual(first);
  });

  it("returns deep-cloned data so callers cannot mutate the cache", async () => {
    const first = await fixture.store.getStudents();
    first[0].name = "TAMPERED";

    const second = await fixture.store.getStudents();

    expect(second[0].name).toBe("Ishaan Verma");
  });

  it("includes the lowercase st003 progress log entry", async () => {
    const logs = await fixture.store.getProgressLogs();

    expect(logs.some((log) => log.log_id === "L010" && log.student_id === "st003")).toBe(
      true,
    );
  });

  it("includes the duplicate S057 session rows", async () => {
    const sessions = await fixture.store.getSessions();

    expect(sessions.filter((session) => session.session_id === "S057")).toHaveLength(2);
  });
});

describe("writes", () => {
  it("persists session changes across reads", async () => {
    const sessions = await fixture.store.getSessions();
    const updated = sessions.map((session) =>
      session.session_id === "S005"
        ? { ...session, start: "2026-12-28T17:30:00+05:30" }
        : session,
    );
    await fixture.store.saveSessions(updated);

    expect(s005(await fixture.store.getSessions())?.start).toBe(
      "2026-12-28T17:30:00+05:30",
    );
  });

  it("persists runtime escalation and feedback records", async () => {
    await fixture.store.saveEscalations([
      {
        task_id: "T-0001",
        student_id: "ST009",
        coach_id: "C02",
        reason: "mentor_change",
        summary: "Requesting a mentor change",
        created_at: "2026-12-21T10:00:00+05:30",
      },
    ]);
    await fixture.store.saveFeedback([
      {
        feedback_id: "FB-0001",
        student_id: "ST010",
        text: "Great sessions",
        created_at: "2026-12-21T10:00:00+05:30",
      },
    ]);

    expect((await fixture.store.getEscalations())[0].task_id).toBe("T-0001");
    expect((await fixture.store.getFeedback())[0].feedback_id).toBe("FB-0001");
  });

  it("appends action entries as one JSON object per line", async () => {
    const entry: ActionLogEntry = {
      timestamp: "2026-12-21T10:00:00+05:30",
      tool: "reschedule_session",
      caller_id: "P014",
      role: "parent",
      args: { session_id: "S005" },
      result: { session_id: "S005" },
    };
    await fixture.store.appendAction(entry);
    await fixture.store.appendAction(entry);

    expect(await fixture.store.readActionLog()).toEqual([entry, entry]);
  });
});

describe("withLock", () => {
  it("serializes concurrent read-modify-write work", async () => {
    const order: string[] = [];
    const work = async (label: string): Promise<void> => {
      await fixture.store.withLock("counter", async () => {
        order.push(`${label}:start`);
        await new Promise((resolve) => setImmediate(resolve));
        order.push(`${label}:end`);
      });
    };

    await Promise.all([work("a"), work("b")]);

    expect(order).toEqual(["a:start", "a:end", "b:start", "b:end"]);
  });
});

describe("reset", () => {
  it("restores the original S005 start time after a mutation", async () => {
    const sessions = await fixture.store.getSessions();
    await fixture.store.saveSessions(
      sessions.map((session) =>
        session.session_id === "S005"
          ? { ...session, start: "2026-12-28T17:30:00+05:30" }
          : session,
      ),
    );
    expect(s005(await fixture.store.getSessions())?.start).toBe(
      "2026-12-28T17:30:00+05:30",
    );

    await fixture.store.reset();

    expect(s005(await fixture.store.getSessions())?.start).toBe(originalS005Start);
  });

  it("clears the action log", async () => {
    await fixture.store.appendAction({
      timestamp: "2026-12-21T10:00:00+05:30",
      tool: "log_feedback",
      caller_id: "P001",
      role: "parent",
      args: {},
      result: {},
    });
    expect(await fixture.store.readActionLog()).toHaveLength(1);

    await fixture.store.reset();

    expect(await fixture.store.readActionLog()).toEqual([]);
  });

  it("clears runtime-created stores", async () => {
    await fixture.store.saveEscalations([
      {
        task_id: "T-0001",
        student_id: "ST009",
        coach_id: "C02",
        reason: "mentor_change",
        summary: "x",
        created_at: "2026-12-21T10:00:00+05:30",
      },
    ]);

    await fixture.store.reset();

    expect(await fixture.store.getEscalations()).toEqual([]);
    expect(await fixture.store.getFeedback()).toEqual([]);
  });

  it("clears the cache and re-reads restored files", async () => {
    const sessions = await fixture.store.getSessions();
    await fixture.store.saveSessions(
      sessions.map((session) =>
        session.session_id === "S005" ? { ...session, start: "2000-01-01T00:00:00Z" } : session,
      ),
    );
    await fixture.store.reset();

    expect(s005(await fixture.store.getSessions())?.start).toBe(originalS005Start);
  });

  it("restores every original dataset file verbatim", async () => {
    await fixture.store.reset();

    const runtime = path.join(fixture.directory, ".runtime-data");
    for (const name of [
      "students.json",
      "parents.json",
      "coaches.json",
      "roadmaps.json",
      "sessions.json",
      "progress_logs.json",
      "faqs.json",
      "meta.json",
      "sample_calls.json",
    ]) {
      const original = await readFile(path.join(ORIGINAL_DATA_DIR, name), "utf8");
      const copy = await readFile(path.join(runtime, name), "utf8");
      expect(copy).toBe(original);
    }
  });

  it("is safe to call twice", async () => {
    await fixture.store.reset();

    await expect(fixture.store.reset()).resolves.toBeUndefined();
    expect(await fixture.store.readActionLog()).toEqual([]);
  });
});

describe("createDataStore defaults", () => {
  it("uses the supplied original data directory when not overridden", async () => {
    const runtimeDir = path.join(fixture.directory, "default-options-runtime");
    const store = createDataStore({
      runtimeDir,
      actionLogPath: path.join(fixture.directory, "default-options.jsonl"),
    });

    const meta = await store.getMeta();
    const original = JSON.parse(
      await readFile(path.join(ORIGINAL_DATA_DIR, "meta.json"), "utf8"),
    );

    expect(meta).toEqual(original);
  });
});
