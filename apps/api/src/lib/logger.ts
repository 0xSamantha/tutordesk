import pino from "pino";
import { env } from "../env";

export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: "tutordesk-api" },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers.set-cookie",
      "password",
      "token",
    ],
    censor: "[redacted]",
  },
});
