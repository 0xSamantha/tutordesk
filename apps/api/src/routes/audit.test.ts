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
const ownerEmail = `audit-owner-${suffix}@example.com`;
const tutorEmail = `audit-tutor-${suffix}@example.com`;
const otherOwnerEmail = `audit-other-${suffix}@example.com`;

let workspaceId = "";
let otherWorkspaceId = "";
let agentOwner: ReturnType<typeof request.agent>;
let agentTutor: ReturnType<typeof request.agent>;
let agentOther: ReturnType<typeof request.agent>;

async function signIn(email: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/auth/sign-in/email")
    .set("Origin", "http://localhost:5173")
    .send({ email, password });

  expect(response.status).toBe(200);
  return agent;
}

describe("audit trail", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Audit Owner" },
    });
    const tutor = await auth.api.signUpEmail({
      body: { email: tutorEmail, password, name: "Audit Tutor" },
    });
    const other = await auth.api.signUpEmail({
      body: { email: otherOwnerEmail, password, name: "Other Owner" },
    });

    const [workspace] = await db
      .insert(workspaces)
      .values({ name: "Audit Workspace", slug: `audit-workspace-${suffix}` })
      .returning();
    const [otherWorkspace] = await db
      .insert(workspaces)
      .values({ name: "Other Workspace", slug: `audit-other-${suffix}` })
      .returning();

    if (!workspace || !otherWorkspace) throw new Error("Audit workspace setup failed.");
    workspaceId = workspace.id;
    otherWorkspaceId = otherWorkspace.id;

    await db.insert(memberships).values([
      { workspaceId, userId: owner.user.id, role: "owner", status: "active" },
      { workspaceId, userId: tutor.user.id, role: "tutor", status: "active" },
      { workspaceId: otherWorkspaceId, userId: other.user.id, role: "owner", status: "active" },
    ]);

    agentOwner = await signIn(ownerEmail);
    agentTutor = await signIn(tutorEmail);
    agentOther = await signIn(otherOwnerEmail);
  }, 30_000);

  afterAll(async () => {
    await db.delete(workspaces).where(inArray(workspaces.id, [workspaceId, otherWorkspaceId]));
    await db.delete(user).where(inArray(user.email, [ownerEmail, tutorEmail, otherOwnerEmail]));
  });

  it("records sensitive mutations without private note payloads", async () => {
    const created = await agentOwner.post("/api/v1/students").send({
      firstName: "Audit",
      lastInitial: "A",
      subjects: ["Math"],
      privateNotes: "Do not put this in audit metadata.",
    });
    expect(created.status).toBe(201);

    const updated = await agentOwner
      .patch(`/api/v1/students/${created.body.student.id}`)
      .send({ gradeBand: "6-8" });
    expect(updated.status).toBe(200);

    const archived = await agentOwner.delete(`/api/v1/students/${created.body.student.id}`);
    expect(archived.status).toBe(204);

    const audit = await agentOwner.get("/api/v1/audit-events");
    expect(audit.status).toBe(200);
    expect(audit.body.events.length).toBeGreaterThanOrEqual(3);
    expect(
      audit.body.events.some((event: { action: string }) => event.action === "student.created"),
    ).toBe(true);
    expect(JSON.stringify(audit.body.events)).not.toContain("Do not put this");
    expect(audit.body.events[0].actorEmail).toBe(ownerEmail);
  });

  it("filters by action and paginates", async () => {
    const filtered = await agentOwner.get("/api/v1/audit-events?action=student.created");
    expect(filtered.status).toBe(200);
    expect(filtered.body.events).toHaveLength(1);

    const firstPage = await agentOwner.get("/api/v1/audit-events?limit=1");
    expect(firstPage.body.events).toHaveLength(1);
    expect(typeof firstPage.body.nextCursor).toBe("string");

    const secondPage = await agentOwner.get(
      `/api/v1/audit-events?limit=1&cursor=${encodeURIComponent(firstPage.body.nextCursor)}`,
    );
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.events).toHaveLength(1);
    expect(secondPage.body.events[0].id).not.toBe(firstPage.body.events[0].id);
  });

  it("keeps the audit log owner-only and workspace-scoped", async () => {
    const tutor = await agentTutor.get("/api/v1/audit-events");
    expect(tutor.status).toBe(403);

    const other = await agentOther.get("/api/v1/audit-events");
    expect(other.status).toBe(200);
    expect(other.body.events).toEqual([]);
  });
});
