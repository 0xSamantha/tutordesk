import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, inArray } from "drizzle-orm";
import {
  db,
  lessons,
  memberships,
  students,
  studentGuardians,
  user,
  workspaces,
} from "@tutordesk/db";
import { auth } from "../auth";
import { createApp } from "../app";

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const password = "test-password-123";
const ownerEmail = `calendar-owner-${suffix}@example.com`;
const parentEmail = `calendar-parent-${suffix}@example.com`;

let workspaceId = "";
let ownerId = "";
let linkedStudentId = "";
let otherStudentId = "";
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

function tokenFromUrl(url: string): string {
  return new URL(url).searchParams.get("token") ?? "";
}

describe("calendar feeds", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Calendar Owner" },
    });
    const parent = await auth.api.signUpEmail({
      body: { email: parentEmail, password, name: "Calendar Parent" },
    });
    ownerId = owner.user.id;

    const [workspace] = await db
      .insert(workspaces)
      .values({
        name: "Calendar Workspace",
        slug: `calendar-workspace-${suffix}`,
        timezone: "America/Los_Angeles",
      })
      .returning();

    if (!workspace) throw new Error("Calendar workspace setup failed.");
    workspaceId = workspace.id;

    await db.insert(memberships).values([
      { workspaceId, userId: owner.user.id, role: "owner", status: "active" },
      { workspaceId, userId: parent.user.id, role: "parent", status: "active" },
    ]);

    const [linked, other] = await db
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

    if (!linked || !other) throw new Error("Calendar student setup failed.");
    linkedStudentId = linked.id;
    otherStudentId = other.id;

    await db.insert(studentGuardians).values({
      studentId: linkedStudentId,
      userId: parent.user.id,
      relationship: "Parent",
      isPrimary: true,
      receivesInvoices: true,
    });

    await db.insert(lessons).values([
      {
        workspaceId,
        studentId: linkedStudentId,
        tutorUserId: ownerId,
        startsAt: new Date("2026-12-15T18:00:00.000Z"),
        endsAt: new Date("2026-12-15T19:00:00.000Z"),
        timezone: "America/Los_Angeles",
        mode: "in_person",
        location: "Library",
        status: "scheduled",
        rateCents: 6500,
        privateNotes: "Secret private note.",
      },
      {
        workspaceId,
        studentId: otherStudentId,
        tutorUserId: ownerId,
        startsAt: new Date("2026-12-16T18:00:00.000Z"),
        endsAt: new Date("2026-12-16T19:00:00.000Z"),
        timezone: "America/Los_Angeles",
        mode: "online",
        status: "scheduled",
        rateCents: 7000,
        privateNotes: "Other secret note.",
      },
    ]);

    agentOwner = await signIn(ownerEmail);
    agentParent = await signIn(parentEmail);
  }, 30_000);

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(user).where(inArray(user.email, [ownerEmail, parentEmail]));
  });

  it("serves a tutor feed without private notes", async () => {
    const tokenResponse = await agentOwner.post("/api/v1/calendar/token");
    expect(tokenResponse.status).toBe(201);
    expect(tokenResponse.body.scope).toBe("tutor");

    const token = tokenFromUrl(tokenResponse.body.url);
    const feed = await request(app).get(`/calendar.ics?token=${encodeURIComponent(token)}`);

    expect(feed.status).toBe(200);
    expect(feed.headers["content-type"]).toContain("text/calendar");
    expect(feed.text).toContain("BEGIN:VCALENDAR");
    expect(feed.text).toContain("SUMMARY:Tutoring — Mia R.");
    expect(feed.text).toContain("SUMMARY:Tutoring — Ben T.");
    expect(feed.text).not.toContain("Secret private note");
  });

  it("serves only linked students in a parent feed", async () => {
    const tokenResponse = await agentParent.post("/api/v1/calendar/token");
    expect(tokenResponse.status).toBe(201);
    expect(tokenResponse.body.scope).toBe("parent");

    const token = tokenFromUrl(tokenResponse.body.url);
    const feed = await request(app).get(`/calendar.ics?token=${encodeURIComponent(token)}`);

    expect(feed.status).toBe(200);
    expect(feed.text).toContain("SUMMARY:Tutoring — Mia R.");
    expect(feed.text).not.toContain("SUMMARY:Tutoring — Ben T.");
    expect(feed.text).not.toContain("Secret private note");
  });

  it("revokes a feed token", async () => {
    const tokenResponse = await agentParent.post("/api/v1/calendar/token");
    const token = tokenFromUrl(tokenResponse.body.url);

    const revoked = await agentParent.delete("/api/v1/calendar/token");
    expect(revoked.status).toBe(204);

    const feed = await request(app).get(`/calendar.ics?token=${encodeURIComponent(token)}`);
    expect(feed.status).toBe(404);
  });

  it("rejects an invalid token", async () => {
    const feed = await request(app).get(`/calendar.ics?token=${"x".repeat(43)}`);
    expect(feed.status).toBe(404);
  });
});
