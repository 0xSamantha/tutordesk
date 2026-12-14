import { and, asc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import {
  db,
  lessonReminders,
  lessons,
  students,
  studentGuardians,
  user,
  workspaces,
} from "@tutordesk/db";

export async function scheduleLessonReminder(input: {
  workspaceId: string;
  lessonId: string;
  runAt: Date;
  now: Date;
}) {
  if (input.runAt <= input.now) {
    await cancelLessonReminder(input.lessonId);
    return null;
  }

  const [reminder] = await db
    .insert(lessonReminders)
    .values({
      workspaceId: input.workspaceId,
      lessonId: input.lessonId,
      runAt: input.runAt,
      status: "pending",
      attempts: 0,
      sentAt: null,
      lastError: null,
    })
    .onConflictDoUpdate({
      target: lessonReminders.lessonId,
      set: {
        runAt: input.runAt,
        status: "pending",
        attempts: 0,
        sentAt: null,
        lastError: null,
        updatedAt: new Date(),
      },
    })
    .returning();

  return reminder ?? null;
}

export async function cancelLessonReminder(lessonId: string) {
  await db
    .update(lessonReminders)
    .set({ status: "canceled", updatedAt: new Date() })
    .where(
      and(
        eq(lessonReminders.lessonId, lessonId),
        inArray(lessonReminders.status, ["pending", "sending"]),
      ),
    );
}

export async function cancelRemindersForLessons(lessonIds: string[]) {
  if (lessonIds.length === 0) return;
  await db
    .update(lessonReminders)
    .set({ status: "canceled", updatedAt: new Date() })
    .where(
      and(
        inArray(lessonReminders.lessonId, lessonIds),
        inArray(lessonReminders.status, ["pending", "sending"]),
      ),
    );
}

export async function resetStuckReminders(olderThan: Date) {
  await db
    .update(lessonReminders)
    .set({ status: "pending", updatedAt: new Date() })
    .where(and(eq(lessonReminders.status, "sending"), lt(lessonReminders.updatedAt, olderThan)));
}

export async function claimDueReminders(now: Date, limit = 20) {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: lessonReminders.id })
      .from(lessonReminders)
      .where(and(eq(lessonReminders.status, "pending"), lte(lessonReminders.runAt, now)))
      .orderBy(asc(lessonReminders.runAt))
      .limit(limit)
      .for("update", { skipLocked: true });

    if (rows.length === 0) {
      return [];
    }

    const ids = rows.map((row) => row.id);

    return tx
      .update(lessonReminders)
      .set({
        status: "sending",
        attempts: sql`${lessonReminders.attempts} + 1`,
        updatedAt: new Date(),
      })
      .where(inArray(lessonReminders.id, ids))
      .returning();
  });
}

export async function markReminderSent(id: string) {
  await db
    .update(lessonReminders)
    .set({ status: "sent", sentAt: new Date(), lastError: null, updatedAt: new Date() })
    .where(eq(lessonReminders.id, id));
}

export async function markReminderFailed(id: string, error: string) {
  await db
    .update(lessonReminders)
    .set({ status: "failed", lastError: error.slice(0, 1000), updatedAt: new Date() })
    .where(eq(lessonReminders.id, id));
}

export async function markReminderCanceled(id: string) {
  await db
    .update(lessonReminders)
    .set({ status: "canceled", updatedAt: new Date() })
    .where(eq(lessonReminders.id, id));
}

export async function getReminderData(reminderId: string) {
  const [row] = await db
    .select({
      reminderId: lessonReminders.id,
      lessonId: lessons.id,
      lessonStatus: lessons.status,
      startsAt: lessons.startsAt,
      timezone: lessons.timezone,
      mode: lessons.mode,
      location: lessons.location,
      studentId: students.id,
      studentFirstName: students.firstName,
      studentLastInitial: students.lastInitial,
      workspaceName: workspaces.name,
      tutorEmail: user.email,
      tutorName: user.name,
      reminderStatus: lessonReminders.status,
    })
    .from(lessonReminders)
    .innerJoin(lessons, eq(lessons.id, lessonReminders.lessonId))
    .innerJoin(students, eq(students.id, lessons.studentId))
    .innerJoin(workspaces, eq(workspaces.id, lessonReminders.workspaceId))
    .innerJoin(user, eq(user.id, lessons.tutorUserId))
    .where(eq(lessonReminders.id, reminderId))
    .limit(1);

  if (!row) return null;

  const guardians = await db
    .select({ email: user.email, name: user.name })
    .from(studentGuardians)
    .innerJoin(user, eq(user.id, studentGuardians.userId))
    .where(eq(studentGuardians.studentId, row.studentId));

  return { ...row, guardians };
}

export async function findLessonReminder(lessonId: string) {
  const [row] = await db
    .select()
    .from(lessonReminders)
    .where(eq(lessonReminders.lessonId, lessonId))
    .limit(1);

  return row ?? null;
}
