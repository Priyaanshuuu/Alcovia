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
  name: nonEmptyString.optional(),
});

export const getRoadmapArgs = z.strictObject({
  student_id: idString,
});

export const listSessionsArgs = z.strictObject({
  student_id: idString,
  status: sessionStatusFilter.optional(),
});

export const getProgressArgs = z
  .strictObject({
    student_id: idString,
    from: dateString.optional(),
    to: dateString.optional(),
  })
  .refine(
    (args) => args.from === undefined || args.to === undefined || args.from <= args.to,
    { message: "'from' must not be after 'to'", path: ["from"] },
  );

export const searchFaqsArgs = z.strictObject({
  query: nonEmptyString,
});

export const rescheduleSessionArgs = z.strictObject({
  session_id: idString,
  new_datetime: isoDateTime,
});

export const escalateToCoachArgs = z.strictObject({
  student_id: idString,
  reason: nonEmptyString,
  summary: nonEmptyString,
});

export const logFeedbackArgs = z.strictObject({
  student_id: idString,
  text: nonEmptyString,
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
