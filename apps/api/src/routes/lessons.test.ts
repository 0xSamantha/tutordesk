import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, inArray } from "drizzle-orm";
import { db, memberships, students, user, workspaces } from "@tutordesk/db";
import { auth } from "../auth";
import { createApp } from "../app";

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const password = "test-password-123";
const ownerEmail = `lessons-owner-${suffix}@example.com`;
const parentEmail = `lessons-parent-${suffix}@example.com`;

let workspaceId = "";
let studentAId = "";
let studentBId = "";
let firstLessonId = "";
let agentOwner: ReturnType<typeof request.agent>;
let agentParent: ReturnType<typeof request.agent>;

async function signIn(email: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/auth/sign-in/email")
    .set("Origin", "http://localhost:5173")
    .send({ email, password });

  expect(response.status).toBe(200);
  return agent;
}

async function createLesson(body: Record<string, unknown>) {
  return agentOwner.post("/api/v1/lessons").send(body);
}

describe("lessons", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Lessons Owner" },
    });
    const parent = await auth.api.signUpEmail({
      body: { email: parentEmail, password, name: "Lessons Parent" },
    });

    const [workspace] = await db
      .insert(workspaces)
      .values({
        name: "Lessons Workspace",
        slug: `lessons-workspace-${suffix}`,
        timezone: "America/Los_Angeles",
      })
      .returning();

    if (!workspace) {
      throw new Error("Lessons test workspace setup failed.");
    }

    workspaceId = workspace.id;

    await db.insert(memberships).values([
      { workspaceId, userId: owner.user.id, role: "owner", status: "active" },
      { workspaceId, userId: parent.user.id, role: "parent", status: "active" },
    ]);

    const [studentA, studentB] = await db
      .insert(students)
      .values([
        {
          workspaceId,
          firstName: "Mia",
          lastInitial: "R",
          gradeBand: "6-8",
          subjects: ["Algebra 1"],
          defaultRateCents: 6500,
          primaryTutorId: owner.user.id,
        },
        {
          workspaceId,
          firstName: "Ben",
          lastInitial: "T",
          gradeBand: "9-12",
          subjects: ["Geometry"],
          defaultRateCents: 7000,
          primaryTutorId: owner.user.id,
        },
      ])
      .returning();

    if (!studentA || !studentB) {
      throw new Error("Lessons test student setup failed.");
    }

    studentAId = studentA.id;
    studentBId = studentB.id;

    agentOwner = await signIn(ownerEmail);
    agentParent = await signIn(parentEmail);
  }, 30_000);

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(user).where(inArray(user.email, [ownerEmail, parentEmail]));
  });

  it("creates a lesson and snapshots the student rate", async () => {
    const response = await createLesson({
      studentId: studentAId,
      startsAt: "2026-12-14T17:00:00.000Z",
      durationMinutes: 60,
      mode: "in_person",
      location: "Library",
    });

    expect(response.status).toBe(201);
    expect(response.body.lesson.status).toBe("scheduled");
    expect(response.body.lesson.rateCents).toBe(6500);
    expect(response.body.lesson.version).toBe(1);
    firstLessonId = response.body.lesson.id;
  });

  it("lists lessons in a range with student names", async () => {
    const response = await agentOwner.get(
      "/api/v1/lessons?from=2026-12-14T00:00:00.000Z&to=2026-12-15T00:00:00.000Z",
    );

    expect(response.status).toBe(200);
    expect(response.body.lessons).toHaveLength(1);
    expect(response.body.lessons[0].studentFirstName).toBe("Mia");
    expect(response.body.lessons[0].studentLastInitial).toBe("R");
  });

  it("reads lesson detail", async () => {
    const response = await agentOwner.get(`/api/v1/lessons/${firstLessonId}`);

    expect(response.status).toBe(200);
    expect(response.body.lesson.id).toBe(firstLessonId);
    expect(response.body.student.firstName).toBe("Mia");
  });

  it("rejects student and tutor overlaps", async () => {
    const studentOverlap = await createLesson({
      studentId: studentAId,
      startsAt: "2026-12-14T17:30:00.000Z",
      durationMinutes: 60,
      mode: "online",
    });
    expect(studentOverlap.status).toBe(409);
    expect(studentOverlap.body.error.code).toBe("LESSON_CONFLICT");
    expect(studentOverlap.body.error.details.kind).toBe("student");

    const tutorOverlap = await createLesson({
      studentId: studentBId,
      startsAt: "2026-12-14T17:30:00.000Z",
      durationMinutes: 60,
      mode: "online",
    });
    expect(tutorOverlap.status).toBe(409);
    expect(tutorOverlap.body.error.details.kind).toBe("tutor");
  });

  it("allows an adjacent lesson and reschedules with version checks", async () => {
    const adjacent = await createLesson({
      studentId: studentBId,
      startsAt: "2026-12-14T18:00:00.000Z",
      durationMinutes: 60,
      mode: "online",
      location: "https://example.com/room",
    });
    expect(adjacent.status).toBe(201);

    const updated = await agentOwner
      .patch(`/api/v1/lessons/${firstLessonId}`)
      .send({ version: 1, startsAt: "2026-12-14T19:00:00.000Z", durationMinutes: 60 });

    expect(updated.status).toBe(200);
    expect(updated.body.lesson.version).toBe(2);

    const stale = await agentOwner
      .patch(`/api/v1/lessons/${firstLessonId}`)
      .send({ version: 1, durationMinutes: 45 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("VERSION_CONFLICT");
  });

  it("cancels a scheduled lesson once", async () => {
    const canceled = await agentOwner
      .post(`/api/v1/lessons/${firstLessonId}/cancel`)
      .send({ version: 2, reason: "Student sick" });

    expect(canceled.status).toBe(200);
    expect(canceled.body.lesson.status).toBe("canceled");
    expect(canceled.body.lesson.cancelReason).toBe("Student sick");

    const again = await agentOwner
      .post(`/api/v1/lessons/${firstLessonId}/cancel`)
      .send({ version: 3 });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("LESSON_NOT_CANCELABLE");
  });

  it("keeps parents out", async () => {
    const response = await agentParent.get(
      "/api/v1/lessons?from=2026-12-14T00:00:00.000Z&to=2026-12-15T00:00:00.000Z",
    );
    expect(response.status).toBe(403);
  });
});
