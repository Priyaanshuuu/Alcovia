import type { DataStore } from "@/data/store";
import { invalidRequest } from "@/domain/errors";
import type { Coach, Parent, Role, Student } from "@/domain/types";
import { idsEqual } from "@/services/ids";

export type CallerRecord =
  | { role: "teen"; record: Student }
  | { role: "parent"; record: Parent }
  | { role: "coach"; record: Coach };

export interface AuthContext {
  callerId: string;
  role: Role;
  caller: CallerRecord;
}

/**
 * Resolve the caller against the appropriate dataset.
 * Unknown caller/role combination is `invalid_request` (bad identity context),
 * not `forbidden` (a valid identity lacking permission).
 */
export async function resolveCaller(
  store: DataStore,
  callerId: string,
  role: Role,
): Promise<AuthContext> {
  // IDs are normalized inside `idsEqual`, so no separate trim is needed here.
  const normalizedCallerId = callerId;

  if (role === "teen") {
    const student = (await store.getStudents()).find((s) =>
      idsEqual(s.student_id, normalizedCallerId),
    );
    if (!student) {
      throw invalidRequest("Unknown caller_id for role 'teen'.");
    }
    return {
      callerId: student.student_id,
      role,
      caller: { role: "teen", record: student },
    };
  }

  if (role === "parent") {
    const parent = (await store.getParents()).find((p) =>
      idsEqual(p.parent_id, normalizedCallerId),
    );
    if (!parent) {
      throw invalidRequest("Unknown caller_id for role 'parent'.");
    }
    return {
      callerId: parent.parent_id,
      role,
      caller: { role: "parent", record: parent },
    };
  }

  const coach = (await store.getCoaches()).find((c) =>
    idsEqual(c.coach_id, normalizedCallerId),
  );
  if (!coach) {
    throw invalidRequest("Unknown caller_id for role 'coach'.");
  }
  return {
    callerId: coach.coach_id,
    role,
    caller: { role: "coach", record: coach },
  };
}
