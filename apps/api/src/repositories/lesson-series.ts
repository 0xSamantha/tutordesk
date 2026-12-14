import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, lessonReminders, lessonSeries, lessons, students } from "@tutordesk/db";
import type { LessonMode } from "@tutordesk/shared";
import { AppError } from "../lib/errors";
import { isExclusionViolation } from "../lib/pg-errors";

export async function listLessonSeries(workspaceId: string) {
  return db
    .select({
      id: lessonSeries.id,
      studentId: lessonSeries.studentId,
      studentFirstName: students.firstName,
      studentLastInitial: students.lastInitial,
      tutorUserId: lessonSeries.tutorUserId,
      rrule: lessonSeries.rrule,
      dtstart: lessonSeries.dtstart,
      timezone: lessonSeries.timezone,
      durationMinutes: lessonSeries.durationMinutes,
      mode: lessonSeries.mode,
      location: lessonSeries.location,
      rateCents: lessonSeries.rateCents,
      status: lessonSeries.status,
      createdAt: lessonSeries.createdAt,
    })
    .from(lessonSeries)
    .innerJoin(students, eq(students.id, lessonSeries.studentId))
    .where(eq(lessonSeries.workspaceId, workspaceId))
    .orderBy(desc(lessonSeries.createdAt));
}

export async function createLessonSeries(input: {
  workspaceId: string;
  studentId: string;
  tutorUserId: string;
  rrule: string;
  dtstart: Date;
  timezone: string;
  durationMinutes: number;
  mode: LessonMode;
  location: string | null;
  rateCents: number;
  createdBy: string;
  occurrences: Array<{ startsAt: Date; endsAt: Date }>;
}) {
  try {
    return await db.transaction(async (tx) => {
      const [series] = await tx
        .insert(lessonSeries)
        .values({
          workspaceId: input.workspaceId,
          studentId: input.studentId,
          tutorUserId: input.tutorUserId,
          rrule: input.rrule,
          dtstart: input.dtstart,
          timezone: input.timezone,
          durationMinutes: input.durationMinutes,
          mode: input.mode,
          location: input.location,
          rateCents: input.rateCents,
          status: "active",
          createdBy: input.createdBy,
        })
        .returning();

      if (!series) {
        throw new AppError(500, "SERIES_CREATE_FAILED", "Lesson series creation failed.");
      }

      const createdLessons = await tx
        .insert(lessons)
        .values(
          input.occurrences.map((occurrence) => ({
            workspaceId: input.workspaceId,
            seriesId: series.id,
            studentId: input.studentId,
            tutorUserId: input.tutorUserId,
            startsAt: occurrence.startsAt,
            endsAt: occurrence.endsAt,
            timezone: input.timezone,
            mode: input.mode,
            location: input.location,
            rateCents: input.rateCents,
            status: "scheduled" as const,
          })),
        )
        .returning();

      return { series, lessons: createdLessons };
    });
  } catch (error) {
    if (isExclusionViolation(error)) {
      throw new AppError(409, "LESSON_CONFLICT", "One of the occurrences is already booked.");
    }
    throw error;
  }
}

export async function endLessonSeries(input: {
  workspaceId: string;
  seriesId: string;
  canceledBy: string;
  now: Date;
}) {
  return db.transaction(async (tx) => {
    const [series] = await tx
      .select()
      .from(lessonSeries)
      .where(
        and(eq(lessonSeries.workspaceId, input.workspaceId), eq(lessonSeries.id, input.seriesId)),
      )
      .for("update")
      .limit(1);

    if (!series) {
      return null;
    }

    if (series.status === "ended") {
      return { series, canceledFutureLessons: 0, alreadyEnded: true };
    }

    const [ended] = await tx
      .update(lessonSeries)
      .set({ status: "ended" })
      .where(eq(lessonSeries.id, input.seriesId))
      .returning();

    const canceled = await tx
      .update(lessons)
      .set({
        status: "canceled",
        cancelReason: "Series ended",
        canceledBy: input.canceledBy,
        version: sql`${lessons.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(lessons.workspaceId, input.workspaceId),
          eq(lessons.seriesId, input.seriesId),
          eq(lessons.status, "scheduled"),
          gt(lessons.startsAt, input.now),
        ),
      )
      .returning({ id: lessons.id });

    if (canceled.length > 0) {
      await tx
        .update(lessonReminders)
        .set({ status: "canceled", updatedAt: new Date() })
        .where(
          inArray(
            lessonReminders.lessonId,
            canceled.map((row) => row.id),
          ),
        );
    }

    return {
      series: ended ?? series,
      canceledFutureLessons: canceled.length,
      alreadyEnded: false,
    };
  });
}
