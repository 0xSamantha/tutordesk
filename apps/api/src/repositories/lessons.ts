import { and, asc, eq, gt, inArray, lt, ne, or } from "drizzle-orm";
import { db, lessons, students } from "@tutordesk/db";
import type { LessonMode, LessonStatus } from "@tutordesk/shared";
import { AppError } from "../lib/errors";
import { isExclusionViolation } from "../lib/pg-errors";

export async function listLessons(
  workspaceId: string,
  options: {
    from: Date;
    to: Date;
    studentId?: string;
    status: "all" | LessonStatus;
  },
) {
  const conditions = [
    eq(lessons.workspaceId, workspaceId),
    lt(lessons.startsAt, options.to),
    gt(lessons.endsAt, options.from),
  ];

  if (options.status !== "all") {
    conditions.push(eq(lessons.status, options.status));
  }

  if (options.studentId) {
    conditions.push(eq(lessons.studentId, options.studentId));
  }

  return db
    .select({
      id: lessons.id,
      seriesId: lessons.seriesId,
      studentId: lessons.studentId,
      studentFirstName: students.firstName,
      studentLastInitial: students.lastInitial,
      tutorUserId: lessons.tutorUserId,
      startsAt: lessons.startsAt,
      endsAt: lessons.endsAt,
      timezone: lessons.timezone,
      mode: lessons.mode,
      location: lessons.location,
      status: lessons.status,
      rateCents: lessons.rateCents,
      version: lessons.version,
      createdAt: lessons.createdAt,
      updatedAt: lessons.updatedAt,
    })
    .from(lessons)
    .innerJoin(students, eq(students.id, lessons.studentId))
    .where(and(...conditions))
    .orderBy(asc(lessons.startsAt));
}

export async function getLesson(workspaceId: string, lessonId: string) {
  const [row] = await db
    .select({
      lesson: lessons,
      studentFirstName: students.firstName,
      studentLastInitial: students.lastInitial,
      studentGradeBand: students.gradeBand,
      studentSubjects: students.subjects,
      studentStatus: students.status,
    })
    .from(lessons)
    .innerJoin(students, eq(students.id, lessons.studentId))
    .where(and(eq(lessons.workspaceId, workspaceId), eq(lessons.id, lessonId)))
    .limit(1);

  return row ?? null;
}

export async function getStudentForLesson(workspaceId: string, studentId: string) {
  const [student] = await db
    .select({
      id: students.id,
      firstName: students.firstName,
      lastInitial: students.lastInitial,
      defaultRateCents: students.defaultRateCents,
      status: students.status,
    })
    .from(students)
    .where(and(eq(students.workspaceId, workspaceId), eq(students.id, studentId)))
    .limit(1);

  return student ?? null;
}

export async function findLessonConflict(input: {
  workspaceId: string;
  tutorUserId: string;
  studentId: string;
  startsAt: Date;
  endsAt: Date;
  excludeLessonId?: string;
}) {
  const conditions = [
    eq(lessons.workspaceId, input.workspaceId),
    inArray(lessons.status, ["scheduled", "completed"]),
    lt(lessons.startsAt, input.endsAt),
    gt(lessons.endsAt, input.startsAt),
    or(eq(lessons.tutorUserId, input.tutorUserId), eq(lessons.studentId, input.studentId)),
  ];

  if (input.excludeLessonId) {
    conditions.push(ne(lessons.id, input.excludeLessonId));
  }

  const [row] = await db
    .select({
      id: lessons.id,
      seriesId: lessons.seriesId,
      studentId: lessons.studentId,
      tutorUserId: lessons.tutorUserId,
    })
    .from(lessons)
    .where(and(...conditions))
    .limit(1);

  return row ?? null;
}

export async function createLesson(input: {
  workspaceId: string;
  studentId: string;
  tutorUserId: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  mode: LessonMode;
  location?: string | null;
  rateCents: number;
}) {
  try {
    const [lesson] = await db
      .insert(lessons)
      .values({
        workspaceId: input.workspaceId,
        studentId: input.studentId,
        tutorUserId: input.tutorUserId,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        timezone: input.timezone,
        mode: input.mode,
        location: input.location ?? null,
        rateCents: input.rateCents,
      })
      .returning();

    if (!lesson) {
      throw new AppError(500, "LESSON_CREATE_FAILED", "Lesson creation failed.");
    }

    return lesson;
  } catch (error) {
    if (isExclusionViolation(error)) {
      throw new AppError(409, "LESSON_CONFLICT", "That time is already booked.");
    }
    throw error;
  }
}

export async function updateLesson(
  workspaceId: string,
  lessonId: string,
  expectedVersion: number,
  values: {
    startsAt: Date;
    endsAt: Date;
    mode: LessonMode;
    location: string | null;
    rateCents: number;
  },
) {
  try {
    const [lesson] = await db
      .update(lessons)
      .set({
        ...values,
        version: expectedVersion + 1,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(lessons.workspaceId, workspaceId),
          eq(lessons.id, lessonId),
          eq(lessons.version, expectedVersion),
        ),
      )
      .returning();

    return lesson ?? null;
  } catch (error) {
    if (isExclusionViolation(error)) {
      throw new AppError(409, "LESSON_CONFLICT", "That time is already booked.");
    }
    throw error;
  }
}

export async function cancelLesson(input: {
  workspaceId: string;
  lessonId: string;
  expectedVersion: number;
  reason: string | null;
  canceledBy: string;
}) {
  const [lesson] = await db
    .update(lessons)
    .set({
      status: "canceled",
      cancelReason: input.reason,
      canceledBy: input.canceledBy,
      version: input.expectedVersion + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(lessons.workspaceId, input.workspaceId),
        eq(lessons.id, input.lessonId),
        eq(lessons.version, input.expectedVersion),
        eq(lessons.status, "scheduled"),
      ),
    )
    .returning();

  return lesson ?? null;
}

export async function completeLesson(input: {
  workspaceId: string;
  lessonId: string;
  expectedVersion: number;
  privateNotes: string | null;
  sharedSummary: string | null;
  homework: string | null;
  billable: boolean;
}) {
  const [lesson] = await db
    .update(lessons)
    .set({
      status: "completed",
      privateNotes: input.privateNotes,
      sharedSummary: input.sharedSummary,
      homework: input.homework,
      billable: input.billable,
      version: input.expectedVersion + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(lessons.workspaceId, input.workspaceId),
        eq(lessons.id, input.lessonId),
        eq(lessons.version, input.expectedVersion),
        eq(lessons.status, "scheduled"),
      ),
    )
    .returning();

  return lesson ?? null;
}

export async function markLessonNoShow(input: {
  workspaceId: string;
  lessonId: string;
  expectedVersion: number;
  billable: boolean;
  privateNotes: string | null;
}) {
  const [lesson] = await db
    .update(lessons)
    .set({
      status: "no_show",
      privateNotes: input.privateNotes,
      billable: input.billable,
      version: input.expectedVersion + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(lessons.workspaceId, input.workspaceId),
        eq(lessons.id, input.lessonId),
        eq(lessons.version, input.expectedVersion),
        eq(lessons.status, "scheduled"),
      ),
    )
    .returning();

  return lesson ?? null;
}

export async function updateLessonNotes(input: {
  workspaceId: string;
  lessonId: string;
  expectedVersion: number;
  privateNotes?: string | null;
  sharedSummary?: string | null;
  homework?: string | null;
}) {
  const values: {
    privateNotes?: string | null;
    sharedSummary?: string | null;
    homework?: string | null;
    version: number;
    updatedAt: Date;
  } = {
    version: input.expectedVersion + 1,
    updatedAt: new Date(),
  };

  if (input.privateNotes !== undefined) values.privateNotes = input.privateNotes;
  if (input.sharedSummary !== undefined) values.sharedSummary = input.sharedSummary;
  if (input.homework !== undefined) values.homework = input.homework;

  const [lesson] = await db
    .update(lessons)
    .set(values)
    .where(
      and(
        eq(lessons.workspaceId, input.workspaceId),
        eq(lessons.id, input.lessonId),
        eq(lessons.version, input.expectedVersion),
        inArray(lessons.status, ["completed", "no_show"]),
      ),
    )
    .returning();

  return lesson ?? null;
}
