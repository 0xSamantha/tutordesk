import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq, inArray } from "drizzle-orm";
import {
  auditEvents,
  availabilityExceptions,
  availabilityRules,
  db,
  memberships,
  students,
  user,
  workspaces,
} from "@tutordesk/db";
import { auth } from "../auth";
import { createApp } from "../app";

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const password = "test-password-123";
const ownerEmail = `enforce-owner-${suffix}@example.com`;
const tutorEmail = `enforce-tutor-${suffix}@example.com`;

let workspaceId = "";
let studentId = "";
let agentOwner: ReturnType<typeof request.agent>;
let agentTutor: ReturnType<typeof request.agent>;

async function signIn(email: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/auth/sign-in/email")
    .set("Origin", "http://localhost:5173")
    .send({ email, password });

  expect(response.status).toBe(200);
  return agent;
}

describe("availability enforcement", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Enforce Owner" },
    });
    const tutor = await auth.api.signUpEmail({
      body: { email: tutorEmail, password, name: "Enforce Tutor" },
    });

    const [workspace] = await db
      .insert(workspaces)
      .values({
        name: "Enforce Workspace",
        slug: `enforce-workspace-${suffix}`,
        timezone: "America/Los_Angeles",
      })
      .returning();

    if (!workspace) throw new Error("Workspace setup failed.");
    workspaceId = workspace.id;

    await db.insert(memberships).values([
      { workspaceId, userId: owner.user.id, role: "owner", status: "active" },
      { workspaceId, userId: tutor.user.id, role: "tutor", status: "active" },
    ]);

    const [student] = await db
      .insert(students)
      .values({
        workspaceId,
        firstName: "Mia",
        lastInitial: "R",
        gradeBand: "6-8",
        subjects: ["Algebra 1"],
        defaultRateCents: 6500,
        primaryTutorId: owner.user.id,
      })
      .returning();

    if (!student) throw new Error("Student setup failed.");
    studentId = student.id;

    await db.insert(availabilityRules).values([
      {
        workspaceId,
        tutorUserId: owner.user.id,
        weekday: 1,
        startTime: "09:00",
        endTime: "12:00",
        timezone: "America/Los_Angeles",
      },
      {
        workspaceId,
        tutorUserId: tutor.user.id,
        weekday: 1,
        startTime: "09:00",
        endTime: "12:00",
        timezone: "America/Los_Angeles",
      },
    ]);

    await db.insert(availabilityExceptions).values({
      workspaceId,
      tutorUserId: owner.user.id,
      date: "2026-12-21",
      kind: "unavailable",
      reason: "Holiday",
    });

    agentOwner = await signIn(ownerEmail);
    agentTutor = await signIn(tutorEmail);
  }, 30_000);

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(user).where(inArray(user.email, [ownerEmail, tutorEmail]));
  });

  it("allows a lesson inside weekly availability", async () => {
    const response = await agentOwner.post("/api/v1/lessons").send({
      studentId,
      startsAt: "2026-12-14T17:00:00.000Z",
      durationMinutes: 60,
      mode: "in_person",
    });

    expect(response.status).toBe(201);
  });

  it("rejects outside availability and allows an owner override", async () => {
    const rejected = await agentOwner.post("/api/v1/lessons").send({
      studentId,
      startsAt: "2026-12-14T21:00:00.000Z",
      durationMinutes: 60,
      mode: "in_person",
    });

    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe("OUTSIDE_AVAILABILITY");

    const forced = await agentOwner.post("/api/v1/lessons").send({
      studentId,
      startsAt: "2026-12-14T21:00:00.000Z",
      durationMinutes: 60,
      mode: "in_person",
      force: true,
    });

    expect(forced.status).toBe(201);

    const audits = await db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspaceId),
          eq(auditEvents.action, "lesson.forced_outside_availability"),
        ),
      );
    expect(audits).toHaveLength(1);
  });

  it("does not let a tutor force availability", async () => {
    const response = await agentTutor.post("/api/v1/lessons").send({
      studentId,
      startsAt: "2026-12-14T22:00:00.000Z",
      durationMinutes: 60,
      mode: "online",
      force: true,
    });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });

  it("blocks a full-day unavailable exception", async () => {
    const response = await agentOwner.post("/api/v1/lessons").send({
      studentId,
      startsAt: "2026-12-21T17:00:00.000Z",
      durationMinutes: 60,
      mode: "in_person",
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("OUTSIDE_AVAILABILITY");
  });

  it("rejects and can force a recurring series outside availability", async () => {
    const rejected = await agentOwner.post("/api/v1/lesson-series").send({
      studentId,
      startsAt: "2026-12-15T21:00:00.000Z",
      durationMinutes: 60,
      mode: "in_person",
      recurrence: {
        frequency: "weekly",
        interval: 1,
        until: "2026-12-29",
      },
    });

    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe("OUTSIDE_AVAILABILITY");

    const forced = await agentOwner.post("/api/v1/lesson-series").send({
      studentId,
      startsAt: "2026-12-15T21:00:00.000Z",
      durationMinutes: 60,
      mode: "in_person",
      force: true,
      recurrence: {
        frequency: "weekly",
        interval: 1,
        until: "2026-12-29",
      },
    });

    expect(forced.status).toBe(201);
  });
});
