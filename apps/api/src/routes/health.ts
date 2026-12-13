import { Router } from "express";
import { sql } from "drizzle-orm";
import { db } from "@tutordesk/db";

export const healthRouter = Router();

healthRouter.get("/health", (_request, response) => {
  response.json({
    status: "ok",
    service: "tutordesk-api",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get("/ready", async (_request, response) => {
  try {
    await db.execute(sql`select 1`);
    response.json({
      status: "ready",
      database: "up",
      timestamp: new Date().toISOString(),
    });
  } catch {
    response.status(503).json({
      status: "not_ready",
      database: "down",
      timestamp: new Date().toISOString(),
    });
  }
});
