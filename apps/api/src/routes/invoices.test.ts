import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, inArray } from "drizzle-orm";
import {
  db,
  invoices,
  lessons,
  memberships,
  payments,
  students,
  studentGuardians,
  user,
  workspaces,
} from "@tutordesk/db";
import { auth } from "../auth";
import { createApp } from "../app";
import { clearEmailOutbox, getEmailOutbox } from "../lib/email";
import { stripe } from "../services/stripe";

const app = createApp();
const suffix = randomUUID().slice(0, 8);
const password = "test-password-123";
const ownerEmail = `billing-owner-${suffix}@example.com`;
const parentEmail = `billing-parent-${suffix}@example.com`;

let workspaceId = "";
let parentUserId = "";
let lessonIds: string[] = [];
let firstInvoiceId = "";
let firstInvoiceTotal = 0;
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

describe("invoices and Stripe webhooks", () => {
  beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "Billing Owner" },
    });
    const parent = await auth.api.signUpEmail({
      body: { email: parentEmail, password, name: "Billing Parent" },
    });
    parentUserId = parent.user.id;

    const [workspace] = await db
      .insert(workspaces)
      .values({
        name: "Billing Workspace",
        slug: `billing-workspace-${suffix}`,
        timezone: "America/Los_Angeles",
        invoicePrefix: "TD",
        paymentTermsDays: 7,
      })
      .returning();

    if (!workspace) throw new Error("Billing workspace setup failed.");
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

    if (!student) throw new Error("Billing student setup failed.");

    await db.insert(studentGuardians).values({
      studentId: student.id,
      userId: parent.user.id,
      relationship: "Parent",
      isPrimary: true,
      receivesInvoices: true,
    });

    const createdLessons = await db
      .insert(lessons)
      .values(
        [0, 1, 2, 3].map((index) => ({
          workspaceId,
          studentId: student.id,
          tutorUserId: owner.user.id,
          startsAt: new Date(Date.UTC(2026, 11, 14 + index, 18, 0, 0)),
          endsAt: new Date(Date.UTC(2026, 11, 14 + index, 19, 0, 0)),
          timezone: "America/Los_Angeles",
          mode: "in_person" as const,
          location: "Library",
          status: "completed" as const,
          rateCents: 6500,
          billable: true,
          sharedSummary: "Completed lesson.",
        })),
      )
      .returning();

    lessonIds = createdLessons.map((lesson) => lesson.id);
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

  it("lists eligible lessons and creates a server-totaled invoice", async () => {
    const eligible = await agentOwner.get(`/api/v1/invoices/eligible?parentUserId=${parentUserId}`);
    expect(eligible.status).toBe(200);
    expect(eligible.body.lessons).toHaveLength(4);

    const created = await agentOwner.post("/api/v1/invoices").send({
      parentUserId,
      lessonIds: lessonIds.slice(0, 2),
    });

    expect(created.status).toBe(201);
    expect(created.body.invoice.number).toBe("TD-0001");
    expect(created.body.invoice.totalCents).toBe(13000);
    expect(created.body.invoice.status).toBe("open");
    firstInvoiceId = created.body.invoice.id;
    firstInvoiceTotal = created.body.invoice.totalCents;

    const detail = await agentOwner.get(`/api/v1/invoices/${firstInvoiceId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.items).toHaveLength(2);
    expect(detail.body.parentEmail).toBe(parentEmail);

    const portal = await agentParent.get("/api/v1/portal/invoices");
    expect(portal.status).toBe(200);
    expect(portal.body.invoices).toHaveLength(1);
  });

  it("prevents double-invoicing the same lessons", async () => {
    const response = await agentOwner.post("/api/v1/invoices").send({
      parentUserId,
      lessonIds: [lessonIds[0]],
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("INVOICE_LESSONS_INVALID");
  });

  it("sends the invoice email", async () => {
    const response = await agentOwner.post(`/api/v1/invoices/${firstInvoiceId}/send`);

    expect(response.status).toBe(200);
    const email = getEmailOutbox().find((item) => item.template === "invoice");
    expect(email?.to).toBe(parentEmail);
    expect(email?.subject).toContain("TD-0001");
  });

  it("marks a manual payment and sends a receipt", async () => {
    const response = await agentOwner.post(`/api/v1/invoices/${firstInvoiceId}/mark-paid`).send({
      note: "Paid by Zelle",
    });

    expect(response.status).toBe(200);
    expect(response.body.invoice.status).toBe("paid");
    expect(response.body.invoice.amountPaidCents).toBe(firstInvoiceTotal);

    const rows = await db.select().from(payments).where(eq(payments.invoiceId, firstInvoiceId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.provider).toBe("manual");

    expect(getEmailOutbox().some((item) => item.template === "receipt")).toBe(true);
  });

  it("voids an invoice and makes its lessons eligible again", async () => {
    const created = await agentOwner.post("/api/v1/invoices").send({
      parentUserId,
      lessonIds: [lessonIds[2]],
    });
    expect(created.status).toBe(201);

    const voided = await agentOwner.post(`/api/v1/invoices/${created.body.invoice.id}/void`);
    expect(voided.status).toBe(200);
    expect(voided.body.invoice.status).toBe("void");

    const eligible = await agentOwner.get(`/api/v1/invoices/eligible?parentUserId=${parentUserId}`);
    expect(eligible.body.lessons.some((lesson: { id: string }) => lesson.id === lessonIds[2])).toBe(
      true,
    );
  });

  it("marks an invoice paid from a signed Stripe webhook idempotently", async () => {
    const created = await agentOwner.post("/api/v1/invoices").send({
      parentUserId,
      lessonIds: [lessonIds[3]],
    });
    expect(created.status).toBe(201);

    const event = {
      id: `evt_${suffix}`,
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          id: `cs_${suffix}`,
          object: "checkout.session",
          amount_total: created.body.invoice.totalCents,
          payment_intent: `pi_${suffix}`,
          metadata: {
            invoice_id: created.body.invoice.id,
            workspace_id: workspaceId,
          },
        },
      },
    };
    const payload = JSON.stringify(event);
    const signature = stripe!.webhooks.generateTestHeaderString({
      payload,
      secret: process.env.STRIPE_WEBHOOK_SECRET!,
    });

    const webhook = await request(app)
      .post("/webhooks/stripe")
      .set("stripe-signature", signature)
      .set("content-type", "application/json")
      .send(payload);

    expect(webhook.status).toBe(200);

    const [invoice] = await db
      .select()
      .from(invoices)
      .where(eq(invoices.id, created.body.invoice.id));
    expect(invoice?.status).toBe("paid");

    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.invoiceId, created.body.invoice.id));
    expect(paymentRows).toHaveLength(1);
    expect(paymentRows[0]?.provider).toBe("stripe");
    expect(getEmailOutbox().some((item) => item.template === "receipt")).toBe(true);

    const duplicate = await request(app)
      .post("/webhooks/stripe")
      .set("stripe-signature", signature)
      .set("content-type", "application/json")
      .send(payload);

    expect(duplicate.status).toBe(200);
    expect(duplicate.body.duplicate).toBe(true);

    const paymentRowsAfter = await db
      .select()
      .from(payments)
      .where(eq(payments.invoiceId, created.body.invoice.id));
    expect(paymentRowsAfter).toHaveLength(1);
  });
});
