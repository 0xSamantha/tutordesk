import { Router } from "express";
import { z } from "zod";
import { formatUsd, createInvoiceInputSchema, markInvoicePaidInputSchema } from "@tutordesk/shared";
import { env } from "../env";
import { AppError, notFound } from "../lib/errors";
import { logger } from "../lib/logger";
import { requireWorkspaceAccess } from "../lib/workspace-access";
import { auditRequest } from "../lib/audit-request";
import { rateLimitByUser } from "../middleware/rate-limit";
import { sendInvoiceEmail, sendReceiptEmail } from "../lib/email";
import {
  createInvoice,
  getInvoice,
  listEligibleLessons,
  listInvoices,
  markInvoicePaidManual,
  setInvoiceCheckoutSession,
  voidInvoice,
} from "../repositories/invoices";
import { createInvoiceCheckoutSession } from "../services/stripe";

export const invoicesRouter = Router();

const invoiceIdSchema = z.string().uuid();
const eligibleQuerySchema = z.object({ parentUserId: z.string().min(1) });

function fullDateLabel(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

async function sendReceiptForInvoice(workspaceId: string, invoiceId: string) {
  const detail = await getInvoice(workspaceId, invoiceId);
  if (!detail) return;

  try {
    await sendReceiptEmail({
      to: detail.parentEmail,
      subject: `Receipt for invoice ${detail.invoice.number}`,
      workspaceName: detail.workspaceName,
      parentName: detail.parentName,
      invoiceNumber: detail.invoice.number,
      totalLabel: formatUsd(detail.invoice.totalCents),
      paidDateLabel: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    });
  } catch (error) {
    logger.warn({ err: error, invoiceId }, "Could not send invoice receipt");
  }
}

invoicesRouter.get("/invoices", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  response.json({ invoices: await listInvoices(membership.workspaceId) });
});

invoicesRouter.get("/invoices/eligible", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const query = eligibleQuerySchema.parse(request.query);
  const lessons = await listEligibleLessons(membership.workspaceId, query.parentUserId);

  response.json({ lessons });
});

invoicesRouter.post("/invoices", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const input = createInvoiceInputSchema.parse(request.body);
  const invoice = await createInvoice({
    workspaceId: membership.workspaceId,
    parentUserId: input.parentUserId,
    lessonIds: input.lessonIds,
  });

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "invoice.created",
    entityType: "invoice",
    entityId: invoice.id,
    metadata: { lessons: input.lessonIds.length, totalCents: invoice.totalCents },
  });

  response.status(201).json({ invoice });
});

invoicesRouter.get("/invoices/:invoiceId", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const invoiceId = invoiceIdSchema.parse(request.params.invoiceId);
  const invoice = await getInvoice(membership.workspaceId, invoiceId);

  if (!invoice) throw notFound("Invoice not found.");
  response.json(invoice);
});

invoicesRouter.post("/invoices/:invoiceId/send", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const invoiceId = invoiceIdSchema.parse(request.params.invoiceId);
  const detail = await getInvoice(membership.workspaceId, invoiceId);

  if (!detail) throw notFound("Invoice not found.");
  if (detail.invoice.status === "paid" || detail.invoice.status === "void") {
    throw new AppError(409, "INVOICE_NOT_SENDABLE", "This invoice cannot be sent.");
  }

  await sendInvoiceEmail({
    to: detail.parentEmail,
    subject: `Invoice ${detail.invoice.number} from ${detail.workspaceName}`,
    workspaceName: detail.workspaceName,
    parentName: detail.parentName,
    invoiceNumber: detail.invoice.number,
    totalLabel: formatUsd(detail.invoice.totalCents),
    dueDateLabel: fullDateLabel(detail.invoice.dueDate),
    payUrl: new URL("/portal/invoices", env.APP_BASE_URL).toString(),
  });

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "invoice.sent",
    entityType: "invoice",
    entityId: invoiceId,
  });

  response.json({ invoice: detail.invoice });
});

invoicesRouter.post("/invoices/:invoiceId/void", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const invoiceId = invoiceIdSchema.parse(request.params.invoiceId);
  const invoice = await voidInvoice(membership.workspaceId, invoiceId);

  if (!invoice) throw notFound("Invoice not found.");
  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "invoice.voided",
    entityType: "invoice",
    entityId: invoiceId,
  });
  response.json({ invoice });
});

invoicesRouter.post("/invoices/:invoiceId/mark-paid", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const invoiceId = invoiceIdSchema.parse(request.params.invoiceId);
  const input = markInvoicePaidInputSchema.parse(request.body);
  const invoice = await markInvoicePaidManual({
    workspaceId: membership.workspaceId,
    invoiceId,
    note: input.note ?? null,
  });

  if (!invoice) throw notFound("Invoice not found.");
  await sendReceiptForInvoice(membership.workspaceId, invoiceId);
  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "invoice.paid_manual",
    entityType: "invoice",
    entityId: invoiceId,
    metadata: { totalCents: invoice.totalCents },
  });
  response.json({ invoice });
});

invoicesRouter.post(
  "/invoices/:invoiceId/checkout",
  rateLimitByUser({ name: "checkout", points: 10, windowSeconds: 60 }),
  async (request, response) => {
    const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
    const invoiceId = invoiceIdSchema.parse(request.params.invoiceId);
    const detail = await getInvoice(membership.workspaceId, invoiceId);

    if (!detail) throw notFound("Invoice not found.");
    if (detail.invoice.status !== "open" && detail.invoice.status !== "overdue") {
      throw new AppError(409, "INVOICE_NOT_PAYABLE", "This invoice is not payable.");
    }

    const checkout = await createInvoiceCheckoutSession({
      invoiceId: detail.invoice.id,
      workspaceId: membership.workspaceId,
      invoiceNumber: detail.invoice.number,
      totalCents: detail.invoice.totalCents,
      parentEmail: detail.parentEmail,
    });

    await setInvoiceCheckoutSession(detail.invoice.id, checkout.id);
    await auditRequest(request, {
      workspaceId: membership.workspaceId,
      actorUserId: session.user.id,
      action: "invoice.checkout_created",
      entityType: "invoice",
      entityId: invoiceId,
    });
    response.json({ url: checkout.url });
  },
);
