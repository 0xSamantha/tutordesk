import { AppError } from "../lib/errors";
import { findLessonConflict } from "../repositories/lessons";

export async function assertNoLessonConflict(input: {
  workspaceId: string;
  tutorUserId: string;
  studentId: string;
  startsAt: Date;
  endsAt: Date;
  excludeLessonId?: string;
}) {
  const conflict = await findLessonConflict(input);

  if (conflict) {
    const kind = conflict.studentId === input.studentId ? "student" : "tutor";
    throw new AppError(
      409,
      "LESSON_CONFLICT",
      kind === "student"
        ? "That student already has a lesson at that time."
        : "That time is already booked for this tutor.",
      { conflictLessonId: conflict.id, kind },
    );
  }
}
