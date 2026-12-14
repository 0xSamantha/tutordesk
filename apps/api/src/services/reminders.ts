import { formatInTimeZone } from "@tutordesk/shared";
import { cleanupExpiredRateLimits } from "./rate-limit";
import { logger } from "../lib/logger";
import { sendLessonReminderEmail } from "../lib/email";
import {
  claimDueReminders,
  getReminderData,
  markReminderCanceled,
  markReminderFailed,
  markReminderSent,
  resetStuckReminders,
  scheduleLessonReminder,
} from "../repositories/reminders";

let timer: NodeJS.Timeout | null = null;
let running = false;

export async function syncLessonReminder(input: {
  workspaceId: string;
  lessonId: string;
  startsAt: Date;
  reminderHoursBefore: number;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const runAt = new Date(input.startsAt.getTime() - input.reminderHoursBefore * 60 * 60 * 1000);

  await scheduleLessonReminder({
    workspaceId: input.workspaceId,
    lessonId: input.lessonId,
    runAt,
    now,
  });
}

export async function dispatchDueLessonReminders(now = new Date()) {
  const reminders = await claimDueReminders(now);

  for (const reminder of reminders) {
    try {
      const data = await getReminderData(reminder.id);

      if (!data) {
        await markReminderFailed(reminder.id, "Lesson reminder data not found.");
        continue;
      }

      if (data.lessonStatus !== "scheduled") {
        await markReminderCanceled(reminder.id);
        continue;
      }

      const recipients = [...new Set([data.tutorEmail, ...data.guardians.map((g) => g.email)])];
      if (recipients.length === 0) {
        await markReminderFailed(reminder.id, "No reminder recipients.");
        continue;
      }

      const startsAtLabel = formatInTimeZone(data.startsAt, data.timezone, {
        weekday: "long",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
      const modeLabel = data.mode === "online" ? "Online" : "In person";
      const studentName = `${data.studentFirstName} ${data.studentLastInitial}.`;

      const results = await Promise.allSettled(
        recipients.map((to) =>
          sendLessonReminderEmail({
            to,
            subject: `Lesson reminder: ${studentName}`,
            workspaceName: data.workspaceName,
            studentName,
            startsAtLabel,
            modeLabel,
            location: data.location,
          }),
        ),
      );

      const failure = results.find(
        (result): result is PromiseRejectedResult => result.status === "rejected",
      );

      if (failure) {
        await markReminderFailed(
          reminder.id,
          failure.reason instanceof Error ? failure.reason.message : "Email delivery failed.",
        );
      } else {
        await markReminderSent(reminder.id);
      }
    } catch (error) {
      logger.error({ err: error, reminderId: reminder.id }, "Lesson reminder failed");
      await markReminderFailed(
        reminder.id,
        error instanceof Error ? error.message : "Reminder processing failed.",
      );
    }
  }

  return reminders.length;
}

async function runReminderBatch() {
  if (running) return;
  running = true;

  try {
    await cleanupExpiredRateLimits();
    await dispatchDueLessonReminders();
  } catch (error) {
    logger.error({ err: error }, "Reminder worker batch failed");
  } finally {
    running = false;
  }
}

export function startReminderWorker() {
  if (timer) return;

  void resetStuckReminders(new Date(Date.now() - 15 * 60 * 1000)).catch((error) => {
    logger.error({ err: error }, "Could not reset stuck reminders");
  });

  timer = setInterval(() => {
    void runReminderBatch();
  }, 60_000);

  void runReminderBatch();
}

export function stopReminderWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
