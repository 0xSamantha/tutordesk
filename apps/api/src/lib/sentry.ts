import * as Sentry from "@sentry/node";
import { env } from "../env";

let initialized = false;

export function initSentry() {
  if (!env.SENTRY_DSN) return false;

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT,
    release: env.SENTRY_RELEASE,
    tracesSampleRate: env.NODE_ENV === "production" ? 0.1 : 0,
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.headers;
        delete event.request.data;
      }
      return event;
    },
  });

  initialized = true;
  return true;
}

export function captureServerException(error: unknown, requestId: string) {
  if (!initialized) return;
  Sentry.captureException(error, { tags: { requestId } });
}
