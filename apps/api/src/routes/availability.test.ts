import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, inArray } from "drizzle-orm";
import { db, memberships, user, workspaces } from "@tutordesk/db";
import { auth } from "../auth";
import { createApp } from "../app";

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const password = "test-password-123";
const ownerEmail = `availability-owner-${suffix}@example.com`;
const parentEmail = `availability-parent-${suffix}@example.com`;

let workspaceId = "";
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

describe("availability", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Availability Owner" },
    });
    const parent = await auth.api.signUpEmail({
      body: { email: parentEmail, password, name: "Availability Parent" },
    });

    const [workspace] = await db
      .insert(workspaces)
      .values({
        name: "Availability Workspace",
        slug: `availability-workspace-${suffix}`,
        timezone: "America/Los_Angeles",
      })
      .returning();

    if (!workspace) {
      throw new Error("Availability test workspace setup failed.");
    }

    workspaceId = workspace.id;

    await db.insert(memberships).values([
      { workspaceId, userId: owner.user.id, role: "owner", status: "active" },
      { workspaceId, userId: parent.user.id, role: "parent", status: "active" },
    ]);

    agentOwner = await signIn(ownerEmail);
    agentParent = await signIn(parentEmail);
  }, 30_000);

  afterAll(async () => {
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    await db.delete(user).where(inArray(user.email, [ownerEmail, parentEmail]));
  });

  it("starts empty and defaults the timezone", async () => {
    const response = await agentOwner.get("/api/v1/availability");

    expect(response.status).toBe(200);
    expect(response.body.timezone).toBe("America/Los_Angeles");
    expect(response.body.rules).toEqual([]);
    expect(response.body.exceptions).toEqual([]);
  });

  it("creates non-overlapping weekly rules and rejects overlaps", async () => {
    const morning = await agentOwner.post("/api/v1/availability").send({
      weekday: 1,
      startTime: "09:00",
      endTime: "12:00",
    });

    expect(morning.status).toBe(201);
    expect(morning.body.rule.weekday).toBe(1);
    expect(morning.body.rule.timezone).toBe("America/Los_Angeles");

    const afternoon = await agentOwner.post("/api/v1/availability").send({
      weekday: 1,
      startTime: "13:00",
      endTime: "15:00",
    });
    expect(afternoon.status).toBe(201);

    const overlap = await agentOwner.post("/api/v1/availability").send({
      weekday: 1,
      startTime: "10:00",
      endTime: "11:00",
    });
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe("AVAILABILITY_OVERLAP");

    const invalid = await agentOwner.post("/api/v1/availability").send({
      weekday: 2,
      startTime: "15:00",
      endTime: "14:00",
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("updates a rule and checks overlaps against the merged value", async () => {
    const list = await agentOwner.get("/api/v1/availability");
    const ruleId = list.body.rules[0].id;

    const updated = await agentOwner
      .patch(`/api/v1/availability/${ruleId}`)
      .send({ startTime: "08:00", endTime: "10:00" });

    expect(updated.status).toBe(200);
    expect(updated.body.rule.startTime).toContain("08:00");
    expect(updated.body.rule.endTime).toContain("10:00");

    const overlap = await agentOwner
      .patch(`/api/v1/availability/${ruleId}`)
      .send({ startTime: "14:00", endTime: "16:00" });
    expect(overlap.status).toBe(409);
  });

  it("creates and lists full-day and partial exceptions", async () => {
    const fullDay = await agentOwner.post("/api/v1/availability/exceptions").send({
      date: "2026-12-24",
      kind: "unavailable",
      reason: "Holiday",
    });
    expect(fullDay.status).toBe(201);
    expect(fullDay.body.exception.startTime).toBeNull();

    const partial = await agentOwner.post("/api/v1/availability/exceptions").send({
      date: "2026-12-31",
      startTime: "15:00",
      endTime: "18:00",
      kind: "unavailable",
      reason: "Early close",
    });
    expect(partial.status).toBe(201);

    const list = await agentOwner.get("/api/v1/availability");
    expect(list.body.exceptions).toHaveLength(2);
  });

  it("deletes rules and exceptions", async () => {
    const list = await agentOwner.get("/api/v1/availability");
    const ruleId = list.body.rules[0].id;
    const exceptionId = list.body.exceptions[0].id;

    const deletedRule = await agentOwner.delete(`/api/v1/availability/${ruleId}`);
    expect(deletedRule.status).toBe(204);

    const deletedException = await agentOwner.delete(
      `/api/v1/availability/exceptions/${exceptionId}`,
    );
    expect(deletedException.status).toBe(204);

    const after = await agentOwner.get("/api/v1/availability");
    expect(after.body.rules).toHaveLength(1);
    expect(after.body.exceptions).toHaveLength(1);
  });

  it("keeps parents out", async () => {
    const response = await agentParent.get("/api/v1/availability");
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });
});
