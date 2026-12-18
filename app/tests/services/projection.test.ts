import { describe, expect, it } from "vitest";
import {
  projectEscalation,
  projectFeedback,
  projectProgressLog,
  projectRoadmap,
  projectSession,
  projectStudent,
} from "@/services/projection";

describe("projectStudent", () => {
  it("returns only contract fields", () => {
    const result = projectStudent({
      student_id: "ST001",
      name: "Ishaan Verma",
      grade: 8,
      coach_id: "C01",
      parent_ids: ["P001"],
      status: "active",
      joined_on: "2026-04-12",
      phone: "+91-90000-10001",
    });

    expect(result).toEqual({
      student_id: "ST001",
      name: "Ishaan Verma",
      grade: 8,
      coach_id: "C01",
      status: "active",
    });
    expect(result).not.toHaveProperty("phone");
    expect(result).not.toHaveProperty("parent_ids");
    expect(result).not.toHaveProperty("joined_on");
  });
});

describe("projectSession", () => {
  it("maps summary_for_family to summary and hides internal fields", () => {
    const result = projectSession({
      session_id: "S008",
      student_id: "ST010",
      mentor_id: "M02",
      mentor_name: "Sneha Pillai",
      type: "mentor_1on1",
      start: "2026-12-20T12:30:00Z",
      duration_min: 45,
      status: "completed",
      internal_note: "Came prepared with questions. Strong progress.",
      summary_for_family: "Reviewed progress and set tasks for next week.",
    });

    expect(result).toEqual({
      session_id: "S008",
      student_id: "ST010",
      type: "mentor_1on1",
      mentor_name: "Sneha Pillai",
      start: "2026-12-20T12:30:00Z",
      duration_min: 45,
      status: "completed",
      summary: "Reviewed progress and set tasks for next week.",
    });
    expect(result).not.toHaveProperty("internal_note");
    expect(result).not.toHaveProperty("mentor_id");
    expect(result).not.toHaveProperty("summary_for_family");
  });

  it("normalizes empty summary to null", () => {
    const result = projectSession({
      session_id: "S001",
      student_id: "ST001",
      mentor_id: "M01",
      mentor_name: "Karan Oberoi",
      type: "mentor_1on1",
      start: "2026-12-22T18:00:00+05:30",
      duration_min: 45,
      status: "scheduled",
      internal_note: "",
      summary_for_family: "",
    });

    expect(result.summary).toBeNull();
  });
});

describe("projectProgressLog", () => {
  it("omits logged_by", () => {
    const result = projectProgressLog({
      log_id: "L001",
      student_id: "ST001",
      date: "2026-10-30",
      text: "Missed the weekly task; rescheduled for next week.",
      logged_by: "C01",
    });

    expect(result).toEqual({
      log_id: "L001",
      student_id: "ST001",
      date: "2026-10-30",
      text: "Missed the weekly task; rescheduled for next week.",
    });
    expect(result).not.toHaveProperty("logged_by");
  });
});

describe("projectRoadmap", () => {
  it("returns the roadmap shape without extra fields", () => {
    const result = projectRoadmap({
      student_id: "ST001",
      updated_at: "2026-12-01",
      goals: [
        {
          goal_id: "G1",
          title: "Goal",
          milestones: [
            {
              milestone_id: "M1",
              title: "M",
              status: "done",
              due_date: "2026-01-01",
            },
          ],
        },
      ],
    });

    expect(result.student_id).toBe("ST001");
    expect(result.goals[0].milestones[0]).toEqual({
      milestone_id: "M1",
      title: "M",
      status: "done",
      due_date: "2026-01-01",
    });
  });
});

describe("action projections", () => {
  it("projects escalation without summary", () => {
    expect(
      projectEscalation({
        task_id: "T-0001",
        student_id: "ST009",
        coach_id: "C02",
        reason: "mentor_change",
        summary: "private details",
        created_at: "2026-12-21T10:00:00+05:30",
      }),
    ).toEqual({
      task_id: "T-0001",
      student_id: "ST009",
      coach_id: "C02",
      reason: "mentor_change",
    });
  });

  it("projects feedback without text", () => {
    expect(
      projectFeedback({
        feedback_id: "FB-0001",
        student_id: "ST010",
        text: "private text",
        created_at: "2026-12-21T10:00:00+05:30",
      }),
    ).toEqual({ feedback_id: "FB-0001", student_id: "ST010" });
  });
});
