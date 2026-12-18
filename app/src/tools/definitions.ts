import { AppError } from "@/domain/errors";
import {
  escalateToCoachArgs,
  getProgressArgs,
  getRoadmapArgs,
  listSessionsArgs,
  listStudentsArgs,
  logFeedbackArgs,
  rescheduleSessionArgs,
  searchFaqsArgs,
} from "@/schemas/tools";
import { searchFaqsHandler } from "./handlers/faqs";
import {
  getProgressHandler,
  getRoadmapHandler,
  listSessionsHandler,
  listStudentsHandler,
} from "./handlers/reads";
import { defineTool } from "./types";

/**
 * Handlers for tools not yet implemented (Phase 9) deliberately fail closed
 * instead of touching data.
 */
const pendingHandler = async (): Promise<never> => {
  throw new AppError("not_found", "Tool handler is not available.");
};

/**
 * Descriptions are the exact model-facing catalog from
 * docs/11_TOOL_DISCOVERY_DESIGN.md. They guide tool selection; authorization
 * remains authoritative in the backend.
 */
export const toolDefinitions = [
  defineTool({
    name: "list_students",
    description:
      "List students the current caller is allowed to access. Use when the user asks who they are (teen), which of their children are in the program (parent), or which students they coach (coach). Optionally filter by name. Do not use this to look up students outside the caller's access.",
    argsSchema: listStudentsArgs,
    handler: listStudentsHandler,
  }),
  defineTool({
    name: "get_roadmap",
    description:
      "Get a student's roadmap (goals and milestones with statuses and due dates). Use when asked about goals, milestones, roadmap, or what's next on the plan. Requires student_id the caller is authorized to access.",
    argsSchema: getRoadmapArgs,
    handler: getRoadmapHandler,
  }),
  defineTool({
    name: "list_sessions",
    description:
      "List sessions for an authorized student. Use for upcoming/past sessions, next session, or session times. Pass status='upcoming' for future scheduled sessions, status='past' for sessions that already started, or omit for all. Results are sorted by start time ascending.",
    argsSchema: listSessionsArgs,
    handler: listSessionsHandler,
  }),
  defineTool({
    name: "get_progress",
    description:
      "Get dated progress log entries for an authorized student. Use for progress updates, coach notes, or activity in a date range. Optional from/to are inclusive YYYY-MM-DD dates.",
    argsSchema: getProgressArgs,
    handler: getProgressHandler,
  }),
  defineTool({
    name: "search_faqs",
    description:
      "Search program FAQs for a question. Use for general program policy questions (rescheduling policy, refunds, session length, workshops, contact, privacy). Returns relevant FAQ entries; do not guess policy beyond returned results.",
    argsSchema: searchFaqsArgs,
    handler: searchFaqsHandler,
  }),
  defineTool({
    name: "reschedule_session",
    description:
      "Reschedule an existing scheduled session to a new datetime. Use only when the user clearly asks to move/reschedule a specific session and provides or confirms the new datetime. Requires session_id and ISO 8601 new_datetime with timezone offset. This is a real state-changing action.",
    argsSchema: rescheduleSessionArgs,
    handler: pendingHandler,
  }),
  defineTool({
    name: "escalate_to_coach",
    description:
      "Create an escalation/task for the student's assigned coach. Use when the user asks to contact/escalate to coach or requests coach follow-up (e.g., mentor change). Requires student_id, reason, and summary. Real state-changing action; records an internal task but sends no external message.",
    argsSchema: escalateToCoachArgs,
    handler: pendingHandler,
  }),
  defineTool({
    name: "log_feedback",
    description:
      "Record feedback or a complaint for an authorized student. Use when the user wants to leave feedback/complaint/suggestion. Requires student_id and text. Real state-changing action.",
    argsSchema: logFeedbackArgs,
    handler: pendingHandler,
  }),
] as const;
