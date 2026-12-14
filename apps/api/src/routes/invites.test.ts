import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, inArray } from "drizzle-orm";
import { db, invites, memberships, user, workspaces } from "@tutordesk/db";
import { auth } from "../auth";
import { createApp } from "../app";
import { clearEmailOutbox, getEmailOutbox } from "../lib/email";

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const password = "test-password-123";

const ownerEmail = `invite-owner-${suffix}@example.com`;
const parentEmail = `invite-parent-${suffix}@example.com`;
const outsiderEmail = `invite-outsider-${suffix}@example.com`;

let ownerId = "";
let workspaceId = "";
let agentOwner: ReturnType<typeof request.agent>;
let parentToken = "";

async function signIn(email: string) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/auth/sign-in/email")
    .set("Origin", "http://localhost:5173")
    .send({ email, password });

  expect(response.status).toBe(200);
  return agent;
}

function tokenFromOutbox(): string {
  const email = getEmailOutbox().at(-1);
  expect(email).toBeTruthy();
  const match = email?.text.match(/\/accept-invite\/([A-Za-z0-9_-]+)/);
  expect(match?.[1]).toBeTruthy();
  return match?.[1] ?? "";
}

async function createInvite(email: string) {
  return agentOwner.post("/api/v1/invites").send({ email });
}

describe("invites and parent onboarding", () => {
  beforeAll(async () => {
    const ownerSignUp = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Invite Owner" },
    });
    await auth.api.signUpEmail({
      body: { email: outsiderEmail, password, name: "Existing User" },
    });

    ownerId = ownerSignUp.user.id;

    const [workspace] = await db
      .insert(workspaces)
      .values({ name: "Invite Workspace", slug: `invite-workspace-${suffix}` })
      .returning();

    if (!workspace) {
      throw new Error("Test workspace setup failed.");
    }

    workspaceId = workspace.id;

    await db.insert(memberships).values({
      workspaceId,
      userId: ownerId,
      role: "owner",
      status: "active",
    });

    agentOwner = await signIn(ownerEmail);
  }, 30_000);

  beforeEach(() => {
    clearEmailOutbox();
  });

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(user).where(inArray(user.email, [ownerEmail, parentEmail, outsiderEmail]));
  });

  it("creates an invite, emails a link, and hides the token", async () => {
    const created = await createInvite(parentEmail);

    expect(created.status).toBe(201);
    expect(created.body.invite.email).toBe(parentEmail);
    expect(created.body.invite.role).toBe("parent");
    expect(created.body.invite.status).toBe("pending");
    expect(created.body.invite.token).toBeUndefined();
    expect(created.body.invite.tokenHash).toBeUndefined();

    const email = getEmailOutbox().at(-1);
    expect(email?.to).toBe(parentEmail);
    expect(email?.subject).toContain("TutorDesk");
    expect(email?.text).toContain("http://localhost:5173/accept-invite/");
    parentToken = tokenFromOutbox();

    const list = await agentOwner.get("/api/v1/invites");
    expect(list.status).toBe(200);
    expect(list.body.invites).toHaveLength(1);
    expect(list.body.invites[0].tokenHash).toBeUndefined();
  });

  it("rejects duplicate pending invites and existing members", async () => {
    const duplicate = await createInvite(parentEmail);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("INVITE_EXISTS");

    const existingMember = await createInvite(ownerEmail);
    expect(existingMember.status).toBe(409);
    expect(existingMember.body.error.code).toBe("ALREADY_MEMBER");
  });

  it("publicly validates an invite without exposing private data", async () => {
    const response = await request(app).get(`/api/v1/invites/${parentToken}`);

    expect(response.status).toBe(200);
    expect(response.body.invite.email).toBe(parentEmail);
    expect(response.body.invite.workspaceName).toBe("Invite Workspace");
    expect(response.body.invite.role).toBe("parent");
  });

  it("accepts the invite, creates a parent membership, and signs in", async () => {
    const accepted = await request(app).post(`/api/v1/invites/${parentToken}/accept`).send({
      name: "Invited Parent",
      password,
    });

    expect(accepted.status).toBe(201);
    expect(accepted.body.account.email).toBe(parentEmail);
    expect(accepted.body.account.role).toBe("parent");

    const parentAgent = await signIn(parentEmail);
    const me = await parentAgent.get("/api/v1/me");

    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(parentEmail);
    expect(me.body.memberships).toHaveLength(1);
    expect(me.body.memberships[0].role).toBe("parent");
    expect(me.body.memberships[0].workspace.id).toBe(workspaceId);

    const students = await parentAgent.get("/api/v1/students");
    expect(students.status).toBe(403);

    const inviteAgain = await parentAgent.post("/api/v1/invites").send({
      email: `another-${suffix}@example.com`,
    });
    expect(inviteAgain.status).toBe(403);
  });

  it("rejects a reused invite", async () => {
    const reused = await request(app)
      .post(`/api/v1/invites/${parentToken}/accept`)
      .send({ name: "Second Parent", password });

    expect(reused.status).toBe(410);
    expect(reused.body.error.code).toBe("INVITE_USED");
  });

  it("rejects an expired invite", async () => {
    const otherEmail = `expired-${suffix}@example.com`;
    const created = await createInvite(otherEmail);
    expect(created.status).toBe(201);

    await db
      .update(invites)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(invites.id, created.body.invite.id));

    const token = tokenFromOutbox();
    const expired = await request(app)
      .post(`/api/v1/invites/${token}/accept`)
      .send({ name: "Expired Parent", password });

    expect(expired.status).toBe(410);
    expect(expired.body.error.code).toBe("INVITE_EXPIRED");
  });

  it("rejects an invite for an existing account", async () => {
    const created = await createInvite(outsiderEmail);
    expect(created.status).toBe(201);

    const token = tokenFromOutbox();
    const response = await request(app)
      .post(`/api/v1/invites/${token}/accept`)
      .send({ name: "Existing User", password });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("ACCOUNT_EXISTS");
  });

  it("returns 404 for an unknown invite token", async () => {
    const response = await request(app).get(`/api/v1/invites/${"x".repeat(43)}`);

    expect(response.status).toBe(404);
  });
});
