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
const ownerEmail = `privacy-owner-${suffix}@example.com`;
const parentEmail = `privacy-parent-${suffix}@example.com`;
const owner2Email = `privacy-owner2-${suffix}@example.com`;
const parent2Email = `privacy-parent2-${suffix}@example.com`;

let workspaceId = "";
let workspace2Id = "";
let workspace2Slug = "";
let studentId = "";
let parentUserId = "";
let agentOwner: ReturnType<typeof request.agent>;
let agentParent: ReturnType<typeof request.agent>;
let agentOwner2: ReturnType<typeof request.agent>;

async function signIn(email: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/auth/sign-in/email")
    .set("Origin", "http://localhost:5173")
    .send({ email, password });

  expect(response.status).toBe(200);
  return agent;
}

describe("export and deletion", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Privacy Owner" },
    });
    const parent = await auth.api.signUpEmail({
      body: { email: parentEmail, password, name: "Privacy Parent" },
    });
    const owner2 = await auth.api.signUpEmail({
      body: { email: owner2Email, password, name: "Privacy Owner 2" },
    });
    const parent2 = await auth.api.signUpEmail({
      body: { email: parent2Email, password, name: "Privacy Parent 2" },
    });

    parentUserId = parent.user.id;

    const [workspace] = await db
      .insert(workspaces)
      .values({ name: "Privacy Workspace", slug: `privacy-workspace-${suffix}` })
      .returning();
    const [workspace2] = await db
      .insert(workspaces)
      .values({ name: "Delete Workspace", slug: `delete-workspace-${suffix}` })
      .returning();

    if (!workspace || !workspace2) throw new Error("Privacy workspace setup failed.");
    workspaceId = workspace.id;
    workspace2Id = workspace2.id;
    workspace2Slug = workspace2.slug;

    await db.insert(memberships).values([
      { workspaceId, userId: owner.user.id, role: "owner", status: "active" },
      { workspaceId, userId: parent.user.id, role: "parent", status: "active" },
      { workspaceId: workspace2Id, userId: owner2.user.id, role: "owner", status: "active" },
      { workspaceId: workspace2Id, userId: parent2.user.id, role: "parent", status: "active" },
    ]);

    const [student] = await db
      .insert(students)
      .values({
        workspaceId,
        firstName: "Mia",
        lastInitial: "R",
        gradeBand: "6-8",
        subjects: ["Math"],
        defaultRateCents: 6500,
        primaryTutorId: owner.user.id,
        privateNotes: "Private student note.",
      })
      .returning();

    if (!student) throw new Error("Privacy student setup failed.");
    studentId = student.id;

    await db.insert(studentGuardians).values({
      studentId,
      userId: parent.user.id,
      relationship: "Parent",
      isPrimary: true,
      receivesInvoices: true,
    });

    await db.insert(lessons).values({
      workspaceId,
      studentId,
      tutorUserId: owner.user.id,
      startsAt: new Date("2026-12-14T18:00:00.000Z"),
      endsAt: new Date("2026-12-14T19:00:00.000Z"),
      timezone: "America/Los_Angeles",
      mode: "in_person",
      status: "completed",
      rateCents: 6500,
      billable: true,
      privateNotes: "Private lesson note.",
      sharedSummary: "Shared lesson summary.",
      homework: "Homework.",
    });

    const [student2] = await db
      .insert(students)
      .values({
        workspaceId: workspace2Id,
        firstName: "Delete",
        lastInitial: "D",
        subjects: ["Math"],
        defaultRateCents: 5000,
        primaryTutorId: owner2.user.id,
      })
      .returning();
    if (!student2) throw new Error("Delete student setup failed.");

    await db.insert(studentGuardians).values({
      studentId: student2.id,
      userId: parent2.user.id,
      relationship: "Parent",
      isPrimary: true,
      receivesInvoices: true,
    });

    agentOwner = await signIn(ownerEmail);
    agentParent = await signIn(parentEmail);
    agentOwner2 = await signIn(owner2Email);
  }, 30_000);

  afterAll(async () => {
    await db.delete(workspaces).where(inArray(workspaces.id, [workspaceId, workspace2Id]));
    await db
      .delete(user)
      .where(inArray(user.email, [ownerEmail, parentEmail, owner2Email, parent2Email]));
  });

  it("exports parent data without private notes", async () => {
    const response = await agentParent.get("/api/v1/portal/export");

    expect(response.status).toBe(200);
    expect(response.headers["content-disposition"]).toContain("attachment");
    expect(response.text).toContain("Shared lesson summary.");
    expect(response.text).not.toContain("Private lesson note.");
    expect(response.text).not.toContain("Private student note.");
  });

  it("exports the full workspace for the owner", async () => {
    const response = await agentOwner.get("/api/v1/workspace/export");

    expect(response.status).toBe(200);
    expect(response.text).toContain("Private lesson note.");
    expect(response.text).toContain("Private student note.");
    expect(response.text).toContain(parentEmail);
  });

  it("anonymizes a parent account and revokes access", async () => {
    const response = await agentParent.post("/api/v1/portal/delete-account").send({
      confirm: "DELETE",
      password,
    });

    expect(response.status).toBe(204);

    const [deletedUser] = await db.select().from(user).where(eq(user.id, parentUserId));
    expect(deletedUser?.name).toBe("Deleted parent");
    expect(deletedUser?.email).toContain("deleted+");

    const me = await agentParent.get("/api/v1/me");
    expect(me.status).toBe(401);

    const guardians = await db
      .select()
      .from(studentGuardians)
      .where(eq(studentGuardians.studentId, studentId));
    expect(guardians).toHaveLength(0);
  });

  it("deletes a workspace and its orphaned members", async () => {
    const wrongSlug = await agentOwner2.post("/api/v1/workspace/delete").send({
      confirmSlug: "wrong",
      password,
    });
    expect(wrongSlug.status).toBe(400);

    const wrongPassword = await agentOwner2.post("/api/v1/workspace/delete").send({
      confirmSlug: workspace2Slug,
      password: "wrong-password",
    });
    expect(wrongPassword.status).toBe(401);

    const deleted = await agentOwner2.post("/api/v1/workspace/delete").send({
      confirmSlug: workspace2Slug,
      password,
    });
    expect(deleted.status).toBe(204);

    const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspace2Id));
    expect(workspace).toBeUndefined();

    const users = await db
      .select()
      .from(user)
      .where(inArray(user.email, [owner2Email, parent2Email]));
    expect(users).toHaveLength(0);
  });
});
