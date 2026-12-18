import type { z } from "zod";
import { notFound } from "@/domain/errors";
import { currentTimeMs } from "@/services/clock";
import { idsEqual, normalizeText } from "@/services/ids";
import {
  projectProgressLog,
  projectRoadmap,
  projectSession,
  projectStudent,
} from "@/services/projection";
import type {
  getProgressArgs,
  getRoadmapArgs,
  listSessionsArgs,
  listStudentsArgs,
} from "@/schemas/tools";
import { resolveAuthorizedStudent, studentsForCaller } from "../shared";
import type { ToolExecutionContext } from "../types";

/** Safe, read-only tools. Every handler authorizes before returning any record. */

export async function listStudentsHandler(
  args: z.output<typeof listStudentsArgs>,
  { auth, store }: ToolExecutionContext,
): Promise<{ students: ReturnType<typeof projectStudent>[] }> {
  const accessible = await studentsForCaller(auth, store);
  const needle = args.name === undefined ? undefined : normalizeText(args.name);

  const matches =
    needle === undefined
      ? accessible
      : accessible.filter((student) =>
          normalizeText(student.name).includes(needle),
        );

  matches.sort((a, b) => a.student_id.localeCompare(b.student_id));
  return { students: matches.map(projectStudent) };
}

export async function getRoadmapHandler(
  args: z.output<typeof getRoadmapArgs>,
  { auth, store }: ToolExecutionContext,
): Promise<ReturnType<typeof projectRoadmap>> {
  const student = await resolveAuthorizedStudent(auth, store, args.student_id);
  const roadmap = (await store.getRoadmaps()).find((entry) =>
    idsEqual(entry.student_id, student.student_id),
  );
  if (!roadmap) {
    throw notFound("Roadmap not found for this student.");
  }
  return projectRoadmap(roadmap);
}

export async function listSessionsHandler(
  args: z.output<typeof listSessionsArgs>,
  { auth, store }: ToolExecutionContext,
): Promise<{ sessions: ReturnType<typeof projectSession>[] }> {
  const student = await resolveAuthorizedStudent(auth, store, args.student_id);
  const now = await currentTimeMs(store);

  const sessions = (await store.getSessions())
    .filter((session) => idsEqual(session.student_id, student.student_id))
    .filter((session) => {
      if (args.status === undefined) return true;
      const start = Date.parse(session.start);
      return args.status === "upcoming"
        ? session.status === "scheduled" && start > now
        : start <= now;
    })
    .sort(
      (a, b) =>
        Date.parse(a.start) - Date.parse(b.start) ||
        a.session_id.localeCompare(b.session_id),
    );

  return { sessions: sessions.map(projectSession) };
}

export async function getProgressHandler(
  args: z.output<typeof getProgressArgs>,
  { auth, store }: ToolExecutionContext,
): Promise<{ entries: ReturnType<typeof projectProgressLog>[] }> {
  const student = await resolveAuthorizedStudent(auth, store, args.student_id);

  const entries = (await store.getProgressLogs())
    .filter((log) => idsEqual(log.student_id, student.student_id))
    .filter((log) => args.from === undefined || log.date >= args.from)
    .filter((log) => args.to === undefined || log.date <= args.to)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.log_id.localeCompare(b.log_id),
    );

  return { entries: entries.map(projectProgressLog) };
}
