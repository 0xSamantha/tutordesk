import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { db, rateLimitCounters } from "@tutordesk/db";
import { rateLimitByIp } from "../middleware/rate-limit";
import { consumeRateLimit } from "../services/rate-limit";

const suffix = randomUUID().slice(0, 8);

describe("rate limiting", () => {
  afterAll(async () => {
    await db.delete(rateLimitCounters);
  });

  it("allows the limit, rejects the next request, and resets the next window", async () => {
    const key = `test:${suffix}`;
    const now = new Date("2026-12-14T12:00:00.000Z");

    const first = await consumeRateLimit({ key, limit: 2, windowSeconds: 60, now });
    const second = await consumeRateLimit({ key, limit: 2, windowSeconds: 60, now });
    const third = await consumeRateLimit({ key, limit: 2, windowSeconds: 60, now });
    const nextWindow = await consumeRateLimit({
      key,
      limit: 2,
      windowSeconds: 60,
      now: new Date("2026-12-14T12:01:00.000Z"),
    });

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBe(60);
    expect(nextWindow.allowed).toBe(true);
  });

  it("returns 429 and Retry-After from middleware", async () => {
    const app = express();
    app.get(
      "/limited",
      rateLimitByIp({ name: `middleware-${suffix}`, points: 2, windowSeconds: 60, enabled: true }),
      (_request, response) => response.json({ ok: true }),
    );

    expect((await request(app).get("/limited")).status).toBe(200);
    expect((await request(app).get("/limited")).status).toBe(200);

    const limited = await request(app).get("/limited");
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
  });
});
