import { describe, expect, it } from "vitest";
import type { ToolName } from "@/domain/types";
import { parseArgs } from "@/schemas/parse";
import { toolArgSchemas } from "@/schemas/tools";
import { sampleCall } from "../fixtures/sample-calls";

const allTools = Object.keys(toolArgSchemas) as ToolName[];

describe("toolArgSchemas registry", () => {
  it("contains exactly the 8 required tools", () => {
    expect(allTools).toHaveLength(8);
    expect(allTools).toEqual([
      "list_students",
      "get_roadmap",
      "list_sessions",
      "get_progress",
      "search_faqs",
      "reschedule_session",
      "escalate_to_coach",
      "log_feedback",
    ]);
  });

  it.each(allTools)("%s accepts its canonical sample args", (tool) => {
    expect(() => parseArgs(toolArgSchemas[tool], sampleCall(tool).request.args)).not.toThrow();
  });

  it.each(allTools)("%s rejects an unknown extra arg", (tool) => {
    const args = { ...sampleCall(tool).request.args, injected_field: true };

    expect(() => parseArgs(toolArgSchemas[tool], args)).toThrow();
  });
});

describe("list_students args", () => {
  it("accepts empty args", () => {
    expect(parseArgs(toolArgSchemas.list_students, {})).toEqual({});
  });

  it("trims a name filter", () => {
    expect(parseArgs(toolArgSchemas.list_students, { name: " aarav " })).toEqual({
      name: "aarav",
    });
  });

  it("rejects an empty name", () => {
    expect(() => parseArgs(toolArgSchemas.list_students, { name: "   " })).toThrow();
  });
});

describe("get_roadmap args", () => {
  it("requires student_id", () => {
    expect(() => parseArgs(toolArgSchemas.get_roadmap, {})).toThrow();
  });

  it("accepts a lowercase student_id", () => {
    expect(parseArgs(toolArgSchemas.get_roadmap, { student_id: "st003" })).toEqual({
      student_id: "st003",
    });
  });
});

describe("list_sessions args", () => {
  it("accepts an omitted status", () => {
    expect(parseArgs(toolArgSchemas.list_sessions, { student_id: "ST001" })).toEqual({
      student_id: "ST001",
    });
  });

  it.each(["upcoming", "past"])("accepts status %s", (status) => {
    expect(
      parseArgs(toolArgSchemas.list_sessions, { student_id: "ST001", status }),
    ).toEqual({ student_id: "ST001", status });
  });

  it("rejects an invalid status", () => {
    expect(() =>
      parseArgs(toolArgSchemas.list_sessions, { student_id: "ST001", status: "future" }),
    ).toThrow();
  });
});

describe("get_progress args", () => {
  it("accepts from only", () => {
    expect(
      parseArgs(toolArgSchemas.get_progress, { student_id: "ST012", from: "2026-11-01" }),
    ).toEqual({ student_id: "ST012", from: "2026-11-01" });
  });

  it("accepts to only", () => {
    expect(
      parseArgs(toolArgSchemas.get_progress, { student_id: "ST012", to: "2026-12-21" }),
    ).toEqual({ student_id: "ST012", to: "2026-12-21" });
  });

  it("accepts an inclusive range where from equals to", () => {
    expect(
      parseArgs(toolArgSchemas.get_progress, {
        student_id: "ST012",
        from: "2026-12-21",
        to: "2026-12-21",
      }),
    ).toEqual({ student_id: "ST012", from: "2026-12-21", to: "2026-12-21" });
  });

  it("rejects from after to with the exact contract message", () => {
    expect(() =>
      parseArgs(toolArgSchemas.get_progress, {
        student_id: "ST012",
        from: "2026-12-22",
        to: "2026-12-21",
      }),
    ).toThrowError(
      expect.objectContaining({
        message: "Invalid request: from: 'from' must not be after 'to'",
      }),
    );
  });

  it("rejects an impossible date", () => {
    expect(() =>
      parseArgs(toolArgSchemas.get_progress, { student_id: "ST012", from: "2026-02-30" }),
    ).toThrow();
  });
});

describe("search_faqs args", () => {
  it("accepts a query", () => {
    expect(parseArgs(toolArgSchemas.search_faqs, { query: "refunds" })).toEqual({
      query: "refunds",
    });
  });

  it("rejects an empty query", () => {
    expect(() => parseArgs(toolArgSchemas.search_faqs, { query: " " })).toThrow();
  });
});

describe("reschedule_session args", () => {
  it("accepts the sample datetime", () => {
    expect(
      parseArgs(toolArgSchemas.reschedule_session, {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00+05:30",
      }),
    ).toEqual({
      session_id: "S005",
      new_datetime: "2026-12-28T17:30:00+05:30",
    });
  });

  it("rejects a datetime without an offset", () => {
    expect(() =>
      parseArgs(toolArgSchemas.reschedule_session, {
        session_id: "S005",
        new_datetime: "2026-12-28T17:30:00",
      }),
    ).toThrow();
  });
});

describe("action args", () => {
  it.each(["escalate_to_coach", "log_feedback"] as const)(
    "%s requires non-empty text fields",
    (tool) => {
      const required =
        tool === "escalate_to_coach"
          ? ["student_id", "reason", "summary"]
          : ["student_id", "text"];

      for (const field of required) {
        const args: Record<string, unknown> = {
          student_id: "ST009",
          reason: "mentor_change",
          summary: "please help",
          text: "feedback",
        };
        args[field] = "  ";
        expect(() => parseArgs(toolArgSchemas[tool], args)).toThrow();
      }
    },
  );
});
