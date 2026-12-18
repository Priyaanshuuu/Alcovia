import type { z } from "zod";
import { assertCanAccessSession } from "@/auth/policy";
import { LOCK_RESOURCES } from "@/data/constants";
import { invalidRequest, needsClarification, notFound } from "@/domain/errors";
import type { EscalationTask, FeedbackItem } from "@/domain/types";
import { appendActionLog } from "@/services/action-log";
import { currentTime, currentTimeMs } from "@/services/clock";
import { idsEqual, nextSequentialId } from "@/services/ids";
import { projectEscalation, projectFeedback, projectSession } from "@/services/projection";
import type {
  escalateToCoachArgs,
  logFeedbackArgs,
  rescheduleSessionArgs,
} from "@/schemas/tools";
import { resolveAuthorizedStudent } from "../shared";
import type { ToolExecutionContext } from "../types";

/** State-changing tools: authorize, validate, mutate atomically, then log. */

export async function rescheduleSessionHandler(
  args: z.output<typeof rescheduleSessionArgs>,
  { auth, store }: ToolExecutionContext,
): Promise<{ session: ReturnType<typeof projectSession> }> {
  return store.withLock(LOCK_RESOURCES.sessions, async () => {
    const sessions = await store.getSessions();
    const matches = sessions.filter((session) =>
      idsEqual(session.session_id, args.session_id),
    );

    if (matches.length === 0) {
      throw notFound("Session not found.");
    }
    if (matches.length > 1) {
      throw needsClarification(
        "Multiple sessions share this ID; please identify the intended session.",
      );
    }

    const targetIndex = sessions.findIndex((session) =>
      idsEqual(session.session_id, args.session_id),
    );
    const session = sessions[targetIndex];
    assertCanAccessSession(auth, session);

    const now = await currentTimeMs(store);
    const newStart = Date.parse(args.new_datetime);
    const currentStart = Date.parse(session.start);

    if (session.status !== "scheduled") {
      throw invalidRequest("Only scheduled sessions can be rescheduled.");
    }
    if (currentStart <= now) {
      throw invalidRequest("This session has already started.");
    }
    if (!Number.isFinite(newStart) || newStart <= now) {
      throw invalidRequest("New datetime must be a valid future ISO datetime.");
    }

    const newEnd = newStart + session.duration_min * 60_000;
    const overlaps = sessions.some((other, index) => {
      if (index === targetIndex) return false;
      if (!idsEqual(other.student_id, session.student_id)) return false;
      if (other.status === "cancelled") return false;
      const start = Date.parse(other.start);
      const end = start + other.duration_min * 60_000;
      return start < newEnd && newStart < end;
    });
    if (overlaps) {
      throw invalidRequest("The new time overlaps another session.");
    }

    const updated = sessions.map((entry, index) =>
      index === targetIndex ? { ...entry, start: args.new_datetime } : entry,
    );
    await store.saveSessions(updated);

    const result = projectSession({ ...session, start: args.new_datetime });
    await appendActionLog(store, {
      tool: "reschedule_session",
      callerId: auth.callerId,
      role: auth.role,
      args,
      result: {
        session_id: result.session_id,
        student_id: result.student_id,
        start: result.start,
      },
    });

    return { session: result };
  });
}

export async function escalateToCoachHandler(
  args: z.output<typeof escalateToCoachArgs>,
  { auth, store }: ToolExecutionContext,
): Promise<{ task: ReturnType<typeof projectEscalation> }> {
  return store.withLock(LOCK_RESOURCES.escalations, async () => {
    const student = await resolveAuthorizedStudent(auth, store, args.student_id);
    // The coach always comes from the student record, never from caller input.
    const coachId = student.coach_id.trim();
    if (!coachId) {
      throw needsClarification("No coach is assigned to this student.");
    }

    const existing = await store.getEscalations();
    const task: EscalationTask = {
      task_id: nextSequentialId(
        "T-",
        existing.map((entry) => entry.task_id),
      ),
      student_id: student.student_id,
      coach_id: coachId,
      reason: args.reason,
      summary: args.summary,
      created_at: await currentTime(store),
    };

    await store.saveEscalations([...existing, task]);

    const result = projectEscalation(task);
    await appendActionLog(store, {
      tool: "escalate_to_coach",
      callerId: auth.callerId,
      role: auth.role,
      args,
      result: { ...result },
    });

    return { task: result };
  });
}

export async function logFeedbackHandler(
  args: z.output<typeof logFeedbackArgs>,
  { auth, store }: ToolExecutionContext,
): Promise<{ feedback: ReturnType<typeof projectFeedback> }> {
  return store.withLock(LOCK_RESOURCES.feedback, async () => {
    const student = await resolveAuthorizedStudent(auth, store, args.student_id);
    const existing = await store.getFeedback();
    const item: FeedbackItem = {
      feedback_id: nextSequentialId(
        "FB-",
        existing.map((entry) => entry.feedback_id),
      ),
      student_id: student.student_id,
      text: args.text,
      created_at: await currentTime(store),
    };

    await store.saveFeedback([...existing, item]);

    const result = projectFeedback(item);
    await appendActionLog(store, {
      tool: "log_feedback",
      callerId: auth.callerId,
      role: auth.role,
      args,
      result: { ...result },
    });

    return { feedback: result };
  });
}
