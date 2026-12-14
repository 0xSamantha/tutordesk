import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { inArray } from "drizzle-orm";
import { db, memberships, user, workspaces } from "@tutordesk/db";
import { auth } from "../auth";
import { createApp } from "../app";

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const password = "test-password-123";

const ownerAEmail = `owner-a-${suffix}@example.com`;
const ownerBEmail = `owner-b-${suffix}@example.com`;
const parentAEmail = `parent-a-${suffix}@example.com`;

let ownerAId = "";
let ownerBId = "";
let parentAId = "";
let workspaceAId = "";
let workspaceBId = "";
let studentAId = "";
let studentBId = "";

let agentA: ReturnType<typeof request.agent>;
let agentB: ReturnType<typeof request.agent>;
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

async function createStudent(
  agent: ReturnType<typeof request.agent>,
  overrides: Record<string, unknown> = {},
) {
  return agent.post("/api/v1/students").send({
    firstName: "Mia",
    lastInitial: "R",
    gradeBand: "6-8",
    subjects: ["Math"],
    defaultRateCents: 6000,
    privateNotes: "Prefers worked examples.",
    ...overrides,
  });
}

describe("student and guardian API", () => {
  beforeAll(async () => {
    const ownerASignUp = await auth.api.signUpEmail({
      body: { email: ownerAEmail, password, name: "Owner A" },
    });
    const ownerBSignUp = await auth.api.signUpEmail({
      body: { email: ownerBEmail, password, name: "Owner B" },
    });
    const parentASignUp = await auth.api.signUpEmail({
      body: { email: parentAEmail, password, name: "Parent A" },
    });

    ownerAId = ownerASignUp.user.id;
    ownerBId = ownerBSignUp.user.id;
    parentAId = parentASignUp.user.id;

    const [workspaceA] = await db
      .insert(workspaces)
      .values({ name: "Workspace A", slug: `workspace-a-${suffix}` })
      .returning();
    const [workspaceB] = await db
      .insert(workspaces)
      .values({ name: "Workspace B", slug: `workspace-b-${suffix}` })
      .returning();

    if (!workspaceA || !workspaceB) {
      throw new Error("Test workspace setup failed.");
    }

    workspaceAId = workspaceA.id;
    workspaceBId = workspaceB.id;

    await db.insert(memberships).values([
      { workspaceId: workspaceAId, userId: ownerAId, role: "owner", status: "active" },
      { workspaceId: workspaceBId, userId: ownerBId, role: "owner", status: "active" },
      { workspaceId: workspaceAId, userId: parentAId, role: "parent", status: "active" },
    ]);

    agentA = await signIn(ownerAEmail);
    agentB = await signIn(ownerBEmail);
    agentParent = await signIn(parentAEmail);
  }, 30_000);

  afterAll(async () => {
    await db.delete(workspaces).where(inArray(workspaces.id, [workspaceAId, workspaceBId]));
    await db.delete(user).where(inArray(user.id, [ownerAId, ownerBId, parentAId]));
  });

  it("creates, reads, and updates a student", async () => {
    const created = await createStudent(agentA, {
      firstName: "Mia",
      lastInitial: "r",
      subjects: ["Algebra 1", "Study skills"],
    });

    expect(created.status).toBe(201);
    expect(created.body.student.firstName).toBe("Mia");
    expect(created.body.student.lastInitial).toBe("R");
    expect(created.body.student.primaryTutorId).toBe(ownerAId);
    expect(created.body.student.status).toBe("active");

    studentAId = created.body.student.id;

    const detail = await agentA.get(`/api/v1/students/${studentAId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.guardians).toEqual([]);

    const patched = await agentA
      .patch(`/api/v1/students/${studentAId}`)
      .send({ gradeBand: "9-12", defaultRateCents: 7000 });

    expect(patched.status).toBe(200);
    expect(patched.body.student.gradeBand).toBe("9-12");
    expect(patched.body.student.defaultRateCents).toBe(7000);
  });

  it("rejects unknown fields and invalid input", async () => {
    const unknownField = await createStudent(agentA, {
      workspaceId: workspaceBId,
    });
    expect(unknownField.status).toBe(400);
    expect(unknownField.body.error.code).toBe("VALIDATION_ERROR");

    const badInitial = await createStudent(agentA, { lastInitial: "ABC" });
    expect(badInitial.status).toBe(400);
    expect(badInitial.body.error.code).toBe("VALIDATION_ERROR");

    const emptyPatch = await agentA.patch(`/api/v1/students/${studentAId}`).send({});
    expect(emptyPatch.status).toBe(400);
  });

  it("prevents parents from using owner/tutor student routes", async () => {
    const list = await agentParent.get("/api/v1/students");
    expect(list.status).toBe(403);
    expect(list.body.error.code).toBe("FORBIDDEN");

    const create = await createStudent(agentParent);
    expect(create.status).toBe(403);
  });

  it("lists workspace members for guardian linking", async () => {
    const parents = await agentA.get("/api/v1/members?role=parent");
    expect(parents.status).toBe(200);
    expect(parents.body.members).toHaveLength(1);
    expect(parents.body.members[0].userId).toBe(parentAId);

    const all = await agentA.get("/api/v1/members");
    expect(all.status).toBe(200);
    expect(all.body.members.length).toBeGreaterThanOrEqual(2);

    const denied = await agentParent.get("/api/v1/members");
    expect(denied.status).toBe(403);
  });

  it("does not expose another workspace's student", async () => {
    const createdB = await createStudent(agentB, { firstName: "Other" });
    expect(createdB.status).toBe(201);
    studentBId = createdB.body.student.id;

    const read = await agentA.get(`/api/v1/students/${studentBId}`);
    expect(read.status).toBe(404);

    const patch = await agentA
      .patch(`/api/v1/students/${studentBId}`)
      .send({ firstName: "Stolen" });
    expect(patch.status).toBe(404);

    const archive = await agentA.delete(`/api/v1/students/${studentBId}`);
    expect(archive.status).toBe(404);

    const link = await agentA
      .post(`/api/v1/students/${studentBId}/guardians`)
      .send({ userId: parentAId, relationship: "Parent" });
    expect(link.status).toBe(404);
  });

  it("links, updates, and unlinks a guardian", async () => {
    const linked = await agentA.post(`/api/v1/students/${studentAId}/guardians`).send({
      userId: parentAId,
      relationship: "Parent",
      isPrimary: true,
      receivesInvoices: true,
    });

    expect(linked.status).toBe(201);
    expect(linked.body.guardian.userId).toBe(parentAId);
    expect(linked.body.guardian.isPrimary).toBe(true);

    const detail = await agentA.get(`/api/v1/students/${studentAId}`);
    expect(detail.body.guardians).toHaveLength(1);
    expect(detail.body.guardians[0].email).toBe(parentAEmail);

    const relinked = await agentA
      .post(`/api/v1/students/${studentAId}/guardians`)
      .send({ userId: parentAId, relationship: "Mother", isPrimary: false });
    expect(relinked.status).toBe(201);
    expect(relinked.body.guardian.relationship).toBe("Mother");
    expect(relinked.body.guardian.isPrimary).toBe(false);

    const unlinked = await agentA.delete(`/api/v1/students/${studentAId}/guardians/${parentAId}`);
    expect(unlinked.status).toBe(204);

    const afterUnlink = await agentA.get(`/api/v1/students/${studentAId}`);
    expect(afterUnlink.body.guardians).toEqual([]);
  });

  it("paginates with a cursor", async () => {
    for (const name of ["Ava", "Ben", "Cleo"]) {
      const created = await createStudent(agentA, { firstName: name });
      expect(created.status).toBe(201);
    }

    const firstPage = await agentA.get("/api/v1/students?limit=2&status=all");
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.students).toHaveLength(2);
    expect(typeof firstPage.body.nextCursor).toBe("string");

    const secondPage = await agentA.get(
      `/api/v1/students?limit=2&status=all&cursor=${encodeURIComponent(firstPage.body.nextCursor)}`,
    );
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.students.length).toBeGreaterThan(0);

    const firstIds = firstPage.body.students.map((student: { id: string }) => student.id);
    const secondIds = secondPage.body.students.map((student: { id: string }) => student.id);
    expect(secondIds.some((id: string) => firstIds.includes(id))).toBe(false);
  });

  it("archives a student and hides them from the default list", async () => {
    const archived = await agentA.delete(`/api/v1/students/${studentAId}`);
    expect(archived.status).toBe(204);

    const activeList = await agentA.get("/api/v1/students");
    const activeIds = activeList.body.students.map((student: { id: string }) => student.id);
    expect(activeIds).not.toContain(studentAId);

    const archivedList = await agentA.get("/api/v1/students?status=archived");
    const archivedIds = archivedList.body.students.map((student: { id: string }) => student.id);
    expect(archivedIds).toContain(studentAId);
  });
});
