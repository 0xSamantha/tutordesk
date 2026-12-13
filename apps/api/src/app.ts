import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth";
import { env } from "./env";
import { logger } from "./lib/logger";
import { apiNotFound, errorHandler } from "./middleware/errors";
import { healthRouter } from "./routes/health";
import { meRouter } from "./routes/me";
import { studentsRouter } from "./routes/students";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(
    pinoHttp({
      logger,
      genReqId(request, response) {
        const incoming = request.headers["x-request-id"];
        const requestId =
          typeof incoming === "string" && incoming.length > 0 && incoming.length <= 128
            ? incoming
            : randomUUID();
        response.setHeader("x-request-id", requestId);
        return requestId;
      },
      customLogLevel(_request, response, error) {
        if (error || response.statusCode >= 500) return "error";
        if (response.statusCode >= 400) return "warn";
        return "info";
      },
    }),
  );

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
          fontSrc: ["'self'", "data:"],
          connectSrc: ["'self'", env.WEB_ORIGIN, env.BETTER_AUTH_URL],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );

  app.use(
    cors({
      origin: [env.WEB_ORIGIN, env.BETTER_AUTH_URL],
      credentials: true,
    }),
  );

  app.use("/api/auth", toNodeHandler(auth));
  app.use(express.json({ limit: "100kb" }));

  app.use(healthRouter);
  app.use("/api/v1", meRouter);
  app.use("/api/v1", studentsRouter);
  app.use("/api", apiNotFound);

  if (env.NODE_ENV === "production") {
    const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));

    if (existsSync(webDist)) {
      app.use(express.static(webDist, { index: false, maxAge: "1h" }));
      app.use((request, response, next) => {
        if (request.method !== "GET") {
          next();
          return;
        }

        response.sendFile(path.join(webDist, "index.html"));
      });
    } else {
      logger.warn({ webDist }, "Built web client not found; API is running without the SPA.");
    }
  }

  app.use(errorHandler);

  return app;
}
