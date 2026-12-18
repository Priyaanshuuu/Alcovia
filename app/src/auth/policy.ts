import { forbidden, notFound } from "@/domain/errors";
import type { Faq, Session, Student } from "@/domain/types";
import { idsEqual } from "@/services/ids";
import type { AuthContext } from "./context";

/**
 * Centralized deny-by-default authorization.
 * Tool handlers must call these helpers before reading/mutating protected data.
 */

export function canAccessStudent(ctx: AuthContext, studentId: string): boolean {
  if (ctx.caller.role === "teen") {
    return idsEqual(ctx.caller.record.student_id, studentId);
  }
  if (ctx.caller.role === "parent") {
    return ctx.caller.record.student_ids.some((id) => idsEqual(id, studentId));
  }
  return ctx.caller.record.student_ids.some((id) => idsEqual(id, studentId));
}

export function assertCanAccessStudent(ctx: AuthContext, studentId: string): void {
  if (!canAccessStudent(ctx, studentId)) {
    throw forbidden("You are not allowed to access this student.");
  }
}

/** Resolve a student and enforce object-level authorization. */
export function requireAuthorizedStudent(
  ctx: AuthContext,
  students: Student[],
  studentId: string,
): Student {
  const student = students.find((s) => idsEqual(s.student_id, studentId));
  if (!student) {
    throw notFound("Student not found.");
  }
  assertCanAccessStudent(ctx, student.student_id);
  return student;
}

export function assertCanAccessSession(ctx: AuthContext, session: Session): void {
  assertCanAccessStudent(ctx, session.student_id);
}

export function canSeeInternalFaqs(ctx: AuthContext): boolean {
  return ctx.role === "coach";
}

export function filterFaqsForCaller(ctx: AuthContext, faqs: Faq[]): Faq[] {
  if (canSeeInternalFaqs(ctx)) {
    return faqs.filter((faq) => faq.audience === "all" || faq.audience === "internal");
  }
  return faqs.filter((faq) => faq.audience === "all");
}

export function assertFaqAccess(ctx: AuthContext, faq: Faq): void {
  const allowed = filterFaqsForCaller(ctx, [faq]).length > 0;
  if (!allowed) {
    // Should not happen when filtered, but keeps deny-by-default explicit.
    throw forbidden("You are not allowed to access this FAQ.");
  }
}
