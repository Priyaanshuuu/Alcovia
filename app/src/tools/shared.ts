import { canAccessStudent, requireAuthorizedStudent } from "@/auth/policy";
import type { AuthContext } from "@/auth/context";
import type { DataStore } from "@/data/store";
import type { Student } from "@/domain/types";

/** Shared read-side helpers: relationship checks always run before data is returned. */
export async function studentsForCaller(
  ctx: AuthContext,
  store: DataStore,
): Promise<Student[]> {
  const students = await store.getStudents();
  return students.filter((student) => canAccessStudent(ctx, student.student_id));
}

/** Resolve a student by ID and enforce object-level authorization in one step. */
export async function resolveAuthorizedStudent(
  ctx: AuthContext,
  store: DataStore,
  studentId: string,
): Promise<Student> {
  return requireAuthorizedStudent(ctx, await store.getStudents(), studentId);
}
