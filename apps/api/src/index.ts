import { sqlClient } from "@tutordesk/db";
import { createApp } from "./app";
import { env } from "./env";
import { logger } from "./lib/logger";
import { initSentry } from "./lib/sentry";
import { startReminderWorker, stopReminderWorker } from "./services/reminders";

initSentry();

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, environment: env.NODE_ENV }, "TutorDesk API listening");

  if (env.NODE_ENV !== "test") {
    startReminderWorker();
  }
});

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down");
  stopReminderWorker();

  const forceExit = setTimeout(() => {
    logger.error("Graceful shutdown timed out");
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  server.close(async () => {
    await sqlClient.end();
    clearTimeout(forceExit);
    process.exit(0);
  });
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
