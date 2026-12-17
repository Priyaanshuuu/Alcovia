/**
 * Domain types derived from the supplied synthetic datasets.
 * These describe the persisted record shapes only — they are not response DTOs.
 * Response projections are defined separately in later phases.
 */

export type Role = "teen" | "parent" | "coach";

export type StudentStatus = "active" | "paused";
export type SessionStatus = "scheduled" | "completed" | "cancelled";
export type MilestoneStatus = "done" | "in_progress" | "not_started";
export type FaqAudience = "all" | "internal";

export interface Student {
  student_id: string;
  name: string;
  grade: number;
  coach_id: string;
  parent_ids: string[];
  status: StudentStatus;
  joined_on: string;
  phone: string;
}

export interface Parent {
  parent_id: string;
  name: string;
  student_ids: string[];
  phone: string;
  email: string;
}

export interface Coach {
  coach_id: string;
  name: string;
  email: string;
  student_ids: string[];
}

export interface Milestone {
  milestone_id: string;
  title: string;
  status: MilestoneStatus;
  due_date: string;
}

export interface Goal {
  goal_id: string;
  title: string;
  milestones: Milestone[];
}

export interface Roadmap {
  student_id: string;
  updated_at: string;
  goals: Goal[];
}

export interface Session {
  session_id: string;
  student_id: string;
  mentor_id: string;
  mentor_name: string;
  type: string;
  start: string;
  duration_min: number;
  status: SessionStatus;
  internal_note: string;
  summary_for_family: string;
}

export interface ProgressLog {
  log_id: string;
  student_id: string;
  date: string;
  text: string;
  logged_by: string;
}

export interface Faq {
  faq_id: string;
  question: string;
  answer: string;
  category: string;
  updated_at: string;
  audience: FaqAudience;
}

export interface Meta {
  now: string;
  timezone: string;
  note: string;
}

/** Runtime-created records. */
export interface EscalationTask {
  task_id: string;
  student_id: string;
  coach_id: string;
  reason: string;
  summary: string;
  created_at: string;
}

export interface FeedbackItem {
  feedback_id: string;
  student_id: string;
  text: string;
  created_at: string;
}

export interface ActionLogEntry {
  timestamp: string;
  tool: string;
  caller_id: string;
  role: Role;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

/** Authenticated caller context (supplied by the harness for this take-home). */
export interface CallerContext {
  caller_id: string;
  role: Role;
}

export const TOOL_NAMES = [
  "list_students",
  "get_roadmap",
  "list_sessions",
  "get_progress",
  "search_faqs",
  "reschedule_session",
  "escalate_to_coach",
  "log_feedback",
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];
