import type {
  EscalationTask,
  FeedbackItem,
  ProgressLog,
  Roadmap,
  Session,
  Student,
} from "@/domain/types";

export interface StudentListItem {
  student_id: string;
  name: string;
  grade: number;
  coach_id: string;
  status: Student["status"];
}

export interface SessionListItem {
  session_id: string;
  student_id: string;
  type: string;
  mentor_name: string;
  start: string;
  duration_min: number;
  status: Session["status"];
  summary: string | null;
}

export interface ProgressEntryItem {
  log_id: string;
  student_id: string;
  date: string;
  text: string;
}

export interface FaqItem {
  faq_id: string;
  question: string;
  answer: string;
  updated_at: string;
}

export interface EscalationTaskItem {
  task_id: string;
  student_id: string;
  coach_id: string;
  reason: string;
}

export interface FeedbackItemResult {
  feedback_id: string;
  student_id: string;
}

export function projectStudent(student: Student): StudentListItem {
  return {
    student_id: student.student_id,
    name: student.name,
    grade: student.grade,
    coach_id: student.coach_id,
    status: student.status,
  };
}

export function projectSession(session: Session): SessionListItem {
  const raw = session.summary_for_family;
  return {
    session_id: session.session_id,
    student_id: session.student_id,
    type: session.type,
    mentor_name: session.mentor_name,
    start: session.start,
    duration_min: session.duration_min,
    status: session.status,
    summary: raw === "" ? null : raw,
  };
}

export function projectProgressLog(log: ProgressLog): ProgressEntryItem {
  return {
    log_id: log.log_id,
    student_id: log.student_id,
    date: log.date,
    text: log.text,
  };
}

export function projectFaq(faq: {
  faq_id: string;
  question: string;
  answer: string;
  updated_at: string;
}): FaqItem {
  return {
    faq_id: faq.faq_id,
    question: faq.question,
    answer: faq.answer,
    updated_at: faq.updated_at,
  };
}

export function projectEscalation(task: EscalationTask): EscalationTaskItem {
  return {
    task_id: task.task_id,
    student_id: task.student_id,
    coach_id: task.coach_id,
    reason: task.reason,
  };
}

export function projectFeedback(item: FeedbackItem): FeedbackItemResult {
  return {
    feedback_id: item.feedback_id,
    student_id: item.student_id,
  };
}

/** Roadmap has no sensitive fields in the contract, but we still project explicitly. */
export function projectRoadmap(roadmap: Roadmap): Roadmap {
  return {
    student_id: roadmap.student_id,
    updated_at: roadmap.updated_at,
    goals: roadmap.goals.map((goal) => ({
      goal_id: goal.goal_id,
      title: goal.title,
      milestones: goal.milestones.map((milestone) => ({
        milestone_id: milestone.milestone_id,
        title: milestone.title,
        status: milestone.status,
        due_date: milestone.due_date,
      })),
    })),
  };
}
