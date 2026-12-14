import { Router } from "express";
import { z } from "zod";
import {
  cancelLessonInputSchema,
  completeLessonInputSchema,
  createLessonInputSchema,
  lessonListQuerySchema,
  noShowLessonInputSchema,
  updateLessonInputSchema,
  updateLessonNotesInputSchema,
} from "@tutordesk/shared";
import { AppError, forbidden, notFound } from "../lib/errors";
import { logger } from "../lib/logger";
import { requireWorkspaceAccess } from "../lib/workspace-access";
import {
  cancelLesson,
  createLesson,
  getLesson,
  completeLesson,
  getStudentForLesson,
  listLessons,
  markLessonNoShow,
  updateLesson,
  updateLessonNotes,
} from "../repositories/lessons";
import { auditRequest } from "../lib/audit-request";
import { checkAvailability } from "../services/availability";
import { cancelLessonReminder } from "../repositories/reminders";
import { syncLessonReminder } from "../services/reminders";
import { assertNoLessonConflict } from "../services/lesson-conflicts";

export const lessonsRouter = Router();

const lessonIdSchema = z.string().uuid();

async function syncReminderForLesson(input: {
  lessonId: string;
  startsAt: Date;
  workspaceId: string;
  reminderHoursBefore: number;
}) {
  try {
    await syncLessonReminder(input);
  } catch (error) {
    logger.warn({ err: error, lessonId: input.lessonId }, "Could not schedule lesson reminder");
  }
}

lessonsRouter.get("/lessons", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const query = lessonListQuerySchema.parse(request.query);

  const rows = await listLessons(membership.workspaceId, {
    from: new Date(query.from),
    to: new Date(query.to),
    studentId: query.studentId,
    status: query.status,
  });

  response.json({ lessons: rows });
});

lessonsRouter.post("/lessons", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const input = createLessonInputSchema.parse(request.body);
  const student = await getStudentForLesson(membership.workspaceId, input.studentId);

  if (!student) {
    throw notFound("Student not found.");
  }

  if (student.status !== "active") {
    throw new AppError(409, "STUDENT_ARCHIVED", "Archived students cannot be scheduled.");
  }

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(startsAt.getTime() + input.durationMinutes * 60_000);

  const availability = await checkAvailability({
    workspaceId: membership.workspaceId,
    tutorUserId: session.user.id,
    startsAt,
    endsAt,
    timezone: membership.workspaceTimezone,
  });

  let forced = false;

  if (!availability.allowed) {
    if (!input.force) {
      throw new AppError(
        409,
        "OUTSIDE_AVAILABILITY",
        availability.reason ?? "That time is outside the tutor’s availability.",
      );
    }

    if (membership.role !== "owner") {
      throw forbidden("Only the owner can override availability.");
    }

    forced = true;
  }

  await assertNoLessonConflict({
    workspaceId: membership.workspaceId,
    tutorUserId: session.user.id,
    studentId: student.id,
    startsAt,
    endsAt,
  });

  const lesson = await createLesson({
    workspaceId: membership.workspaceId,
    studentId: student.id,
    tutorUserId: session.user.id,
    startsAt,
    endsAt,
    timezone: membership.workspaceTimezone,
    mode: input.mode,
    location: input.location ?? null,
    rateCents: input.rateCents ?? student.defaultRateCents,
  });

  if (forced) {
    await auditRequest(request, {
      workspaceId: membership.workspaceId,
      actorUserId: session.user.id,
      action: "lesson.forced_outside_availability",
      entityType: "lesson",
      entityId: lesson.id,
      metadata: {
        startsAt: lesson.startsAt.toISOString(),
        endsAt: lesson.endsAt.toISOString(),
      },
    });
  }

  await syncReminderForLesson({
    lessonId: lesson.id,
    startsAt: lesson.startsAt,
    workspaceId: membership.workspaceId,
    reminderHoursBefore: membership.reminderHoursBefore,
  });

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "lesson.created",
    entityType: "lesson",
    entityId: lesson.id,
    metadata: { startsAt: lesson.startsAt.toISOString(), mode: lesson.mode },
  });

  response.status(201).json({ lesson });
});

lessonsRouter.get("/lessons/:lessonId", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const lessonId = lessonIdSchema.parse(request.params.lessonId);
  const row = await getLesson(membership.workspaceId, lessonId);

  if (!row) {
    throw notFound("Lesson not found.");
  }

  response.json({
    lesson: row.lesson,
    student: {
      id: row.lesson.studentId,
      firstName: row.studentFirstName,
      lastInitial: row.studentLastInitial,
      gradeBand: row.studentGradeBand,
      subjects: row.studentSubjects,
      status: row.studentStatus,
    },
  });
});

lessonsRouter.patch("/lessons/:lessonId", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const lessonId = lessonIdSchema.parse(request.params.lessonId);
  const input = updateLessonInputSchema.parse(request.body);
  const row = await getLesson(membership.workspaceId, lessonId);

  if (!row) {
    throw notFound("Lesson not found.");
  }

  if (row.lesson.status !== "scheduled") {
    throw new AppError(409, "LESSON_NOT_EDITABLE", "Only scheduled lessons can be edited.");
  }

  if (row.lesson.version !== input.version) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  const currentDurationMs = row.lesson.endsAt.getTime() - row.lesson.startsAt.getTime();
  const startsAt = input.startsAt ? new Date(input.startsAt) : row.lesson.startsAt;
  const durationMs =
    input.durationMinutes !== undefined ? input.durationMinutes * 60_000 : currentDurationMs;
  const endsAt = new Date(startsAt.getTime() + durationMs);

  const availability = await checkAvailability({
    workspaceId: membership.workspaceId,
    tutorUserId: session.user.id,
    startsAt,
    endsAt,
    timezone: membership.workspaceTimezone,
  });

  let forced = false;

  if (!availability.allowed) {
    if (!input.force) {
      throw new AppError(
        409,
        "OUTSIDE_AVAILABILITY",
        availability.reason ?? "That time is outside the tutor’s availability.",
      );
    }

    if (membership.role !== "owner") {
      throw forbidden("Only the owner can override availability.");
    }

    forced = true;
  }

  await assertNoLessonConflict({
    workspaceId: membership.workspaceId,
    tutorUserId: session.user.id,
    studentId: row.lesson.studentId,
    startsAt,
    endsAt,
    excludeLessonId: lessonId,
  });

  const lesson = await updateLesson(membership.workspaceId, lessonId, input.version, {
    startsAt,
    endsAt,
    mode: input.mode ?? row.lesson.mode,
    location: input.location === undefined ? row.lesson.location : input.location,
    rateCents: input.rateCents ?? row.lesson.rateCents,
  });

  if (!lesson) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  if (forced) {
    await auditRequest(request, {
      workspaceId: membership.workspaceId,
      actorUserId: session.user.id,
      action: "lesson.forced_outside_availability",
      entityType: "lesson",
      entityId: lesson.id,
      metadata: {
        startsAt: lesson.startsAt.toISOString(),
        endsAt: lesson.endsAt.toISOString(),
      },
    });
  }

  await syncReminderForLesson({
    lessonId: lesson.id,
    startsAt: lesson.startsAt,
    workspaceId: membership.workspaceId,
    reminderHoursBefore: membership.reminderHoursBefore,
  });

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "lesson.updated",
    entityType: "lesson",
    entityId: lesson.id,
    metadata: { startsAt: lesson.startsAt.toISOString(), version: lesson.version },
  });

  response.json({ lesson });
});

lessonsRouter.post("/lessons/:lessonId/cancel", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const lessonId = lessonIdSchema.parse(request.params.lessonId);
  const input = cancelLessonInputSchema.parse(request.body);
  const row = await getLesson(membership.workspaceId, lessonId);

  if (!row) {
    throw notFound("Lesson not found.");
  }

  if (row.lesson.status !== "scheduled") {
    throw new AppError(409, "LESSON_NOT_CANCELABLE", "Only scheduled lessons can be canceled.");
  }

  if (row.lesson.version !== input.version) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  const lesson = await cancelLesson({
    workspaceId: membership.workspaceId,
    lessonId,
    expectedVersion: input.version,
    reason: input.reason ?? null,
    canceledBy: session.user.id,
  });

  if (!lesson) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  await cancelLessonReminder(lessonId);
  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "lesson.canceled",
    entityType: "lesson",
    entityId: lessonId,
  });
  response.json({ lesson });
});

lessonsRouter.post("/lessons/:lessonId/complete", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const lessonId = lessonIdSchema.parse(request.params.lessonId);
  const input = completeLessonInputSchema.parse(request.body);
  const row = await getLesson(membership.workspaceId, lessonId);

  if (!row) {
    throw notFound("Lesson not found.");
  }

  if (row.lesson.status !== "scheduled") {
    throw new AppError(409, "LESSON_NOT_COMPLETABLE", "Only scheduled lessons can be completed.");
  }

  if (row.lesson.version !== input.version) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  const lesson = await completeLesson({
    workspaceId: membership.workspaceId,
    lessonId,
    expectedVersion: input.version,
    privateNotes: input.privateNotes ?? row.lesson.privateNotes,
    sharedSummary: input.sharedSummary ?? row.lesson.sharedSummary,
    homework: input.homework ?? row.lesson.homework,
    billable: input.billable ?? row.lesson.billable,
  });

  if (!lesson) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  await cancelLessonReminder(lessonId);
  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "lesson.completed",
    entityType: "lesson",
    entityId: lessonId,
    metadata: { billable: lesson.billable },
  });
  response.json({ lesson });
});

lessonsRouter.post("/lessons/:lessonId/no-show", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const lessonId = lessonIdSchema.parse(request.params.lessonId);
  const input = noShowLessonInputSchema.parse(request.body);
  const row = await getLesson(membership.workspaceId, lessonId);

  if (!row) {
    throw notFound("Lesson not found.");
  }

  if (row.lesson.status !== "scheduled") {
    throw new AppError(
      409,
      "LESSON_NOT_COMPLETABLE",
      "Only scheduled lessons can be marked no-show.",
    );
  }

  if (row.lesson.version !== input.version) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  const lesson = await markLessonNoShow({
    workspaceId: membership.workspaceId,
    lessonId,
    expectedVersion: input.version,
    billable: input.billable,
    privateNotes: input.privateNotes ?? row.lesson.privateNotes,
  });

  if (!lesson) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  await cancelLessonReminder(lessonId);
  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "lesson.no_show",
    entityType: "lesson",
    entityId: lessonId,
    metadata: { billable: lesson.billable },
  });
  response.json({ lesson });
});

lessonsRouter.patch("/lessons/:lessonId/notes", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const lessonId = lessonIdSchema.parse(request.params.lessonId);
  const input = updateLessonNotesInputSchema.parse(request.body);
  const row = await getLesson(membership.workspaceId, lessonId);

  if (!row) {
    throw notFound("Lesson not found.");
  }

  if (row.lesson.status !== "completed" && row.lesson.status !== "no_show") {
    throw new AppError(409, "LESSON_NOT_EDITABLE", "Notes can be edited after completion.");
  }

  if (row.lesson.version !== input.version) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  const lesson = await updateLessonNotes({
    workspaceId: membership.workspaceId,
    lessonId,
    expectedVersion: input.version,
    privateNotes: input.privateNotes,
    sharedSummary: input.sharedSummary,
    homework: input.homework,
  });

  if (!lesson) {
    throw new AppError(409, "VERSION_CONFLICT", "This lesson changed. Refresh and try again.");
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "lesson.notes_updated",
    entityType: "lesson",
    entityId: lessonId,
    metadata: { version: lesson.version },
  });

  response.json({ lesson });
});
