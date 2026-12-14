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
const ownerEmail = `series-owner-${suffix}@example.com`;
const parentEmail = `series-parent-${suffix}@example.com`;

let workspaceId = "";
let studentId = "";
let seriesId = "";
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

function localTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

async function createWeeklySeries() {
  return agentOwner.post("/api/v1/lesson-series").send({
    studentId,
    startsAt: "2027-03-07T17:00:00.000Z",
    durationMinutes: 60,
    mode: "in_person",
    location: "Library",
    recurrence: {
      frequency: "weekly",
      interval: 1,
      until: "2027-03-21",
    },
  });
}

describe("lesson series", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Series Owner" },
    });
    const parent = await auth.api.signUpEmail({
      body: { email: parentEmail, password, name: "Series Parent" },
    });

    const [workspace] = await db
      .insert(workspaces)
      .values({
        name: "Series Workspace",
        slug: `series-workspace-${suffix}`,
        timezone: "America/Los_Angeles",
      })
      .returning();

    if (!workspace) {
      throw new Error("Series test workspace setup failed.");
    }

    workspaceId = workspace.id;

    await db.insert(memberships).values([
      { workspaceId, userId: owner.user.id, role: "owner", status: "active" },
      { workspaceId, userId: parent.user.id, role: "parent", status: "active" },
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

    if (!student) {
      throw new Error("Series test student setup failed.");
    }

    studentId = student.id;
    agentOwner = await signIn(ownerEmail);
    agentParent = await signIn(parentEmail);
  }, 30_000);

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(user).where(inArray(user.email, [ownerEmail, parentEmail]));
  });

  it("materializes a weekly series across a DST transition", async () => {
    const response = await createWeeklySeries();

    expect(response.status).toBe(201);
    expect(response.body.lessonsCreated).toBe(3);
    expect(response.body.series.rrule).toContain("FREQ=WEEKLY");
    expect(response.body.series.summary.toLowerCase()).toContain("week");
    seriesId = response.body.series.id;

    const lessons = await agentOwner.get(
      "/api/v1/lessons?from=2027-03-01T00:00:00.000Z&to=2027-04-01T00:00:00.000Z",
    );

    expect(lessons.status).toBe(200);
    expect(lessons.body.lessons).toHaveLength(3);
    expect(
      lessons.body.lessons.map((lesson: { startsAt: string }) => localTime(lesson.startsAt)),
    ).toEqual(["9:00 AM", "9:00 AM", "9:00 AM"]);
    expect(
      lessons.body.lessons.every((lesson: { seriesId: string }) => lesson.seriesId === seriesId),
    ).toBe(true);
  });

  it("lists the active series with a readable summary", async () => {
    const response = await agentOwner.get("/api/v1/lesson-series");

    expect(response.status).toBe(200);
    expect(response.body.series).toHaveLength(1);
    expect(response.body.series[0].id).toBe(seriesId);
    expect(response.body.series[0].studentFirstName).toBe("Mia");
    expect(response.body.series[0].summary).toBeTruthy();
  });

  it("rejects a series when any occurrence conflicts", async () => {
    const response = await createWeeklySeries();

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("LESSON_CONFLICT");

    const series = await agentOwner.get("/api/v1/lesson-series");
    expect(series.body.series).toHaveLength(1);
  });

  it("ends a series and cancels future scheduled lessons", async () => {
    const response = await agentOwner.delete(`/api/v1/lesson-series/${seriesId}`);

    expect(response.status).toBe(200);
    expect(response.body.series.status).toBe("ended");
    expect(response.body.canceledFutureLessons).toBe(3);

    const lessons = await agentOwner.get(
      "/api/v1/lessons?from=2027-03-01T00:00:00.000Z&to=2027-04-01T00:00:00.000Z",
    );
    expect(
      lessons.body.lessons.every((lesson: { status: string }) => lesson.status === "canceled"),
    ).toBe(true);

    const series = await agentOwner.get("/api/v1/lesson-series");
    expect(series.body.series[0].status).toBe("ended");
  });

  it("keeps parents out", async () => {
    const response = await agentParent.get("/api/v1/lesson-series");
    expect(response.status).toBe(403);
  });
});
