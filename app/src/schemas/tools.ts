import { z } from "zod";
import type { ToolName } from "@/domain/types";
import {
  dateString,
  idString,
  isoDateTime,
  nonEmptyString,
  sessionStatusFilter,
} from "./common";

export const listStudentsArgs = z.strictObject({
  name: nonEmptyString
    .optional()
    .describe("Optional case-insensitive name filter."),
});

export const getRoadmapArgs = z.strictObject({
  student_id: idString.describe("Student ID, e.g. ST001."),
});

export const listSessionsArgs = z.strictObject({
  student_id: idString.describe("Student ID."),
  status: sessionStatusFilter.describe("Optional filter.").optional(),
});

export const getProgressArgs = z
  .strictObject({
    student_id: idString.describe("Student ID."),
    from: dateString.describe("Inclusive start date YYYY-MM-DD.").optional(),
    to: dateString.describe("Inclusive end date YYYY-MM-DD.").optional(),
  })
  .refine(
    (args) => args.from === undefined || args.to === undefined || args.from <= args.to,
    { message: "'from' must not be after 'to'", path: ["from"] },
  );

export const searchFaqsArgs = z.strictObject({
  query: nonEmptyString.describe("Natural language question or keywords."),
});

export const rescheduleSessionArgs = z.strictObject({
  session_id: idString.describe("Session ID."),
  new_datetime: isoDateTime
    .describe("ISO 8601 datetime with offset, e.g. 2026-12-28T17:30:00+05:30."),
});

export const escalateToCoachArgs = z.strictObject({
  student_id: idString.describe("Student ID."),
  reason: nonEmptyString
    .describe("Short reason code/label, e.g. mentor_change."),
  summary: nonEmptyString.describe("Clear summary of the issue/request."),
});

export const logFeedbackArgs = z.strictObject({
  student_id: idString.describe("Student ID."),
  text: nonEmptyString.describe("Feedback/complaint text."),
});

/** Single lookup table used by the dispatcher; keyed by the canonical tool names. */
export const toolArgSchemas = {
  list_students: listStudentsArgs,
  get_roadmap: getRoadmapArgs,
  list_sessions: listSessionsArgs,
  get_progress: getProgressArgs,
  search_faqs: searchFaqsArgs,
  reschedule_session: rescheduleSessionArgs,
  escalate_to_coach: escalateToCoachArgs,
  log_feedback: logFeedbackArgs,
} as const satisfies Record<ToolName, z.ZodType>;
