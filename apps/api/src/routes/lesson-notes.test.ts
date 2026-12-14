import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, inArray } from "drizzle-orm";
import {
  db,
  lessonReminders,
  memberships,
  students,
  studentGuardians,
  user,
  workspaces,
} from "@tutordesk/db";
import { auth } from "../auth";
import { createApp } from "../app";
import { clearEmailOutbox, getEmailOutbox } from "../lib/email";
import { dispatchDueLessonReminders } from "../services/reminders";

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const password = "test-password-123";
const ownerEmail = `notes-owner-${suffix}@example.com`;
const parentEmail = `notes-parent-${suffix}@example.com`;

let workspaceId = "";
let studentId = "";
let lessonId = "";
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

async function createLesson(startsAt: string) {
  return agentOwner.post("/api/v1/lessons").send({
    studentId,
    startsAt,
    durationMinutes: 60,
    mode: "in_person",
    location: "Library",
  });
}

describe("lesson notes, completion, and reminders", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Notes Owner" },
    });
    const parent = await auth.api.signUpEmail({
      body: { email: parentEmail, password, name: "Notes Parent" },
    });

    const [workspace] = await db
      .insert(workspaces)
      .values({
        name: "Notes Workspace",
        slug: `notes-workspace-${suffix}`,
        timezone: "America/Los_Angeles",
        reminderHoursBefore: 24,
      })
      .returning();

    if (!workspace) throw new Error("Notes workspace setup failed.");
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

    if (!student) throw new Error("Notes student setup failed.");
    studentId = student.id;

    await db.insert(studentGuardians).values({
      studentId,
      userId: parent.user.id,
      relationship: "Parent",
      isPrimary: true,
      receivesInvoices: true,
    });

    agentOwner = await signIn(ownerEmail);
    agentParent = await signIn(parentEmail);
  }, 30_000);

  beforeEach(() => {
    clearEmailOutbox();
  });

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(user).where(inArray(user.email, [ownerEmail, parentEmail]));
  });

  it("completes a lesson and shares only the parent-facing fields", async () => {
    const created = await createLesson("2026-12-20T18:00:00.000Z");
    expect(created.status).toBe(201);
    lessonId = created.body.lesson.id;

    const completed = await agentOwner.post(`/api/v1/lessons/${lessonId}/complete`).send({
      version: 1,
      privateNotes: "Private: needs fraction review.",
      sharedSummary: "Worked on fraction equivalence and word problems.",
      homework: "Finish problems 1–6.",
    });

    expect(completed.status).toBe(200);
    expect(completed.body.lesson.status).toBe("completed");
    expect(completed.body.lesson.privateNotes).toContain("Private");

    const reminder = await db
      .select()
      .from(lessonReminders)
      .where(eq(lessonReminders.lessonId, lessonId))
      .limit(1);
    expect(reminder[0]?.status).toBe("canceled");

    const portal = await agentParent.get(`/api/v1/portal/lessons?studentId=${studentId}`);
    expect(portal.status).toBe(200);
    expect(portal.body.lessons).toHaveLength(1);
    expect(portal.body.lessons[0].sharedSummary).toContain("fraction equivalence");
    expect(portal.body.lessons[0].homework).toBe("Finish problems 1–6.");
    expect(portal.body.lessons[0].privateNotes).toBeUndefined();
    expect(portal.body.lessons[0].rateCents).toBeUndefined();
  });

  it("edits notes after completion", async () => {
    const updated = await agentOwner.patch(`/api/v1/lessons/${lessonId}/notes`).send({
      version: 2,
      sharedSummary: "Worked on fractions and checked homework.",
    });

    expect(updated.status).toBe(200);
    expect(updated.body.lesson.version).toBe(3);

    const portal = await agentParent.get(`/api/v1/portal/lessons?studentId=${studentId}`);
    expect(portal.body.lessons[0].sharedSummary).toContain("checked homework");
  });

  it("marks a lesson no-show", async () => {
    const created = await createLesson("2026-12-21T18:00:00.000Z");
    expect(created.status).toBe(201);

    const noShow = await agentOwner.post(`/api/v1/lessons/${created.body.lesson.id}/no-show`).send({
      version: 1,
      billable: false,
      privateNotes: "Did not attend.",
    });

    expect(noShow.status).toBe(200);
    expect(noShow.body.lesson.status).toBe("no_show");
    expect(noShow.body.lesson.billable).toBe(false);
  });

  it("dispatches a due reminder without private notes", async () => {
    const created = await createLesson("2026-12-22T18:00:00.000Z");
    expect(created.status).toBe(201);

    await db
      .update(lessonReminders)
      .set({ runAt: new Date(Date.now() - 60_000) })
      .where(eq(lessonReminders.lessonId, created.body.lesson.id));

    const count = await dispatchDueLessonReminders(new Date());
    expect(count).toBeGreaterThanOrEqual(1);

    const emails = getEmailOutbox();
    expect(emails.some((email) => email.template === "lesson_reminder")).toBe(true);
    expect(emails.some((email) => email.to === parentEmail)).toBe(true);
    expect(emails.some((email) => email.to === ownerEmail)).toBe(true);
    expect(emails.map((email) => email.text).join("\n")).not.toContain("Private:");

    const reminder = await db
      .select()
      .from(lessonReminders)
      .where(eq(lessonReminders.lessonId, created.body.lesson.id))
      .limit(1);
    expect(reminder[0]?.status).toBe("sent");
  });

  it("keeps parents out of completion routes", async () => {
    const created = await createLesson("2026-12-23T18:00:00.000Z");
    const response = await agentParent
      .post(`/api/v1/lessons/${created.body.lesson.id}/complete`)
      .send({ version: 1, sharedSummary: "Not allowed" });

    expect(response.status).toBe(403);
  });
});
