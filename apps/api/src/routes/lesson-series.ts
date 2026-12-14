import { Router } from "express";
import { z } from "zod";
import { createLessonSeriesInputSchema } from "@tutordesk/shared";
import { AppError, forbidden, notFound } from "../lib/errors";
import { requireWorkspaceAccess } from "../lib/workspace-access";
import { listAvailability } from "../repositories/availability";
import { auditRequest } from "../lib/audit-request";
import {
  createLessonSeries,
  endLessonSeries,
  listLessonSeries,
} from "../repositories/lesson-series";
import { getStudentForLesson } from "../repositories/lessons";
import { checkAvailabilityAgainst } from "../services/availability";
import { assertNoLessonConflict } from "../services/lesson-conflicts";
import { describeRRule, generateSeriesOccurrences } from "../services/lesson-series";
import { logger } from "../lib/logger";
import { syncLessonReminder } from "../services/reminders";

export const lessonSeriesRouter = Router();

const seriesIdSchema = z.string().uuid();

lessonSeriesRouter.get("/lesson-series", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const rows = await listLessonSeries(membership.workspaceId);

  response.json({
    series: rows.map((row) => ({
      ...row,
      summary: describeRRule(row.rrule),
    })),
  });
});

lessonSeriesRouter.post("/lesson-series", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const input = createLessonSeriesInputSchema.parse(request.body);
  const student = await getStudentForLesson(membership.workspaceId, input.studentId);

  if (!student) {
    throw notFound("Student not found.");
  }

  if (student.status !== "active") {
    throw new AppError(409, "STUDENT_ARCHIVED", "Archived students cannot be scheduled.");
  }

  const generated = generateSeriesOccurrences({
    startsAt: new Date(input.startsAt),
    timezone: membership.workspaceTimezone,
    durationMinutes: input.durationMinutes,
    recurrence: input.recurrence,
  });

  if (generated.occurrences.length === 0) {
    throw new AppError(400, "NO_OCCURRENCES", "That recurrence does not produce any lessons.");
  }

  const availabilityData = await listAvailability(membership.workspaceId, session.user.id);
  const outside = generated.occurrences.filter(
    (occurrence) =>
      !checkAvailabilityAgainst(
        {
          startsAt: occurrence.startsAt,
          endsAt: occurrence.endsAt,
          timezone: membership.workspaceTimezone,
        },
        availabilityData,
      ).allowed,
  );
  let forcedCount = 0;

  if (outside.length > 0) {
    if (!input.force) {
      throw new AppError(
        409,
        "OUTSIDE_AVAILABILITY",
        `${outside.length} occurrence${outside.length === 1 ? "" : "s"} fall outside the tutor’s availability.`,
        { occurrencesOutside: outside.length },
      );
    }

    if (membership.role !== "owner") {
      throw forbidden("Only the owner can override availability.");
    }

    forcedCount = outside.length;
  }

  for (const occurrence of generated.occurrences) {
    await assertNoLessonConflict({
      workspaceId: membership.workspaceId,
      tutorUserId: session.user.id,
      studentId: student.id,
      startsAt: occurrence.startsAt,
      endsAt: occurrence.endsAt,
    });
  }

  const created = await createLessonSeries({
    workspaceId: membership.workspaceId,
    studentId: student.id,
    tutorUserId: session.user.id,
    rrule: generated.rrule,
    dtstart: generated.occurrences[0]?.startsAt ?? new Date(input.startsAt),
    timezone: membership.workspaceTimezone,
    durationMinutes: input.durationMinutes,
    mode: input.mode,
    location: input.location ?? null,
    rateCents: input.rateCents ?? student.defaultRateCents,
    createdBy: session.user.id,
    occurrences: generated.occurrences,
  });

  if (forcedCount > 0) {
    await auditRequest(request, {
      workspaceId: membership.workspaceId,
      actorUserId: session.user.id,
      action: "lesson_series.forced_outside_availability",
      entityType: "lesson_series",
      entityId: created.series.id,
      metadata: { occurrencesOutside: forcedCount },
    });
  }

  for (const lesson of created.lessons) {
    try {
      await syncLessonReminder({
        workspaceId: membership.workspaceId,
        lessonId: lesson.id,
        startsAt: lesson.startsAt,
        reminderHoursBefore: membership.reminderHoursBefore,
      });
    } catch (error) {
      logger.warn({ err: error, lessonId: lesson.id }, "Could not schedule series reminder");
    }
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "lesson_series.created",
    entityType: "lesson_series",
    entityId: created.series.id,
    metadata: { lessonsCreated: generated.occurrences.length },
  });

  response.status(201).json({
    series: { ...created.series, summary: generated.summary },
    lessonsCreated: generated.occurrences.length,
  });
});

lessonSeriesRouter.delete("/lesson-series/:seriesId", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const seriesId = seriesIdSchema.parse(request.params.seriesId);
  const result = await endLessonSeries({
    workspaceId: membership.workspaceId,
    seriesId,
    canceledBy: session.user.id,
    now: new Date(),
  });

  if (!result) {
    throw notFound("Lesson series not found.");
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "lesson_series.ended",
    entityType: "lesson_series",
    entityId: seriesId,
    metadata: { canceledFutureLessons: result.canceledFutureLessons },
  });

  response.json({
    series: { ...result.series, summary: describeRRule(result.series.rrule) },
    canceledFutureLessons: result.canceledFutureLessons,
    alreadyEnded: result.alreadyEnded,
  });
});
