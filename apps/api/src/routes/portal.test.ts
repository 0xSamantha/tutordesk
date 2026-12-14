import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, inArray } from "drizzle-orm";
import { db, memberships, students, studentGuardians, user, workspaces } from "@tutordesk/db";
import { auth } from "../auth";
import { createApp } from "../app";

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const password = "test-password-123";

const ownerEmail = `portal-owner-${suffix}@example.com`;
const parentEmail = `portal-parent-${suffix}@example.com`;
const otherParentEmail = `portal-other-${suffix}@example.com`;

let workspaceId = "";
let studentId = "";
let agentOwner: ReturnType<typeof request.agent>;
let agentParent: ReturnType<typeof request.agent>;
let agentOtherParent: ReturnType<typeof request.agent>;

async function signIn(email: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/auth/sign-in/email")
    .set("Origin", "http://localhost:5173")
    .send({ email, password });

  expect(response.status).toBe(200);
  return agent;
}

describe("parent portal", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Portal Owner" },
    });
    const parent = await auth.api.signUpEmail({
      body: { email: parentEmail, password, name: "Portal Parent" },
    });
    const otherParent = await auth.api.signUpEmail({
      body: { email: otherParentEmail, password, name: "Other Parent" },
    });

    const [workspace] = await db
      .insert(workspaces)
      .values({ name: "Portal Workspace", slug: `portal-workspace-${suffix}` })
      .returning();

    if (!workspace) {
      throw new Error("Portal test workspace setup failed.");
    }

    workspaceId = workspace.id;

    await db.insert(memberships).values([
      { workspaceId, userId: owner.user.id, role: "owner", status: "active" },
      { workspaceId, userId: parent.user.id, role: "parent", status: "active" },
      { workspaceId, userId: otherParent.user.id, role: "parent", status: "active" },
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
        privateNotes: "Private tutor note.",
      })
      .returning();

    if (!student) {
      throw new Error("Portal test student setup failed.");
    }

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
    agentOtherParent = await signIn(otherParentEmail);
  }, 30_000);

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(user).where(inArray(user.email, [ownerEmail, parentEmail, otherParentEmail]));
  });

  it("returns only linked students and hides private fields", async () => {
    const response = await agentParent.get("/api/v1/portal/students");

    expect(response.status).toBe(200);
    expect(response.body.students).toHaveLength(1);
    expect(response.body.students[0].id).toBe(studentId);
    expect(response.body.students[0].firstName).toBe("Mia");
    expect(response.body.students[0].relationship).toBe("Parent");
    expect(response.body.students[0].privateNotes).toBeUndefined();
    expect(response.body.students[0].defaultRateCents).toBeUndefined();
    expect(response.body.students[0].primaryTutorId).toBeUndefined();
  });

  it("returns a linked student detail", async () => {
    const response = await agentParent.get(`/api/v1/portal/students/${studentId}`);

    expect(response.status).toBe(200);
    expect(response.body.student.id).toBe(studentId);
    expect(response.body.student.subjects).toEqual(["Algebra 1"]);
    expect(response.body.student.privateNotes).toBeUndefined();
  });

  it("does not expose an unlinked student", async () => {
    const list = await agentOtherParent.get("/api/v1/portal/students");
    expect(list.status).toBe(200);
    expect(list.body.students).toEqual([]);

    const detail = await agentOtherParent.get(`/api/v1/portal/students/${studentId}`);
    expect(detail.status).toBe(404);
  });

  it("keeps owner and parent surfaces separate", async () => {
    const ownerPortal = await agentOwner.get("/api/v1/portal/students");
    expect(ownerPortal.status).toBe(403);

    const parentOwnerRoute = await agentParent.get("/api/v1/students");
    expect(parentOwnerRoute.status).toBe(403);
  });
});
