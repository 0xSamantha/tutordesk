import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, lessons, students, studentGuardians } from "@tutordesk/db";
import {
  getParentInvoice,
  listParentInvoices,
  setInvoiceCheckoutSession,
} from "../repositories/invoices";
import { createInvoiceCheckoutSession } from "../services/stripe";
import { rateLimitByUser } from "../middleware/rate-limit";
import { AppError, notFound } from "../lib/errors";
import { requireWorkspaceAccess } from "../lib/workspace-access";

export const portalRouter = Router();

const studentIdSchema = z.string().uuid();
const lessonQuerySchema = z.object({
  studentId: z.string().uuid().optional(),
});
const invoiceIdSchema = z.string().uuid();

function toSharedStudent(row: {
  id: string;
  firstName: string;
  lastInitial: string;
  gradeBand: string | null;
  subjects: string[];
  status: string;
  relationship: string;
  isPrimary: boolean;
}) {
  return {
    id: row.id,
    firstName: row.firstName,
    lastInitial: row.lastInitial,
    gradeBand: row.gradeBand,
    subjects: row.subjects,
    status: row.status,
    relationship: row.relationship,
    isPrimary: row.isPrimary,
  };
}

portalRouter.get("/portal/students", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["parent"]);

  const rows = await db
    .select({
      id: students.id,
      firstName: students.firstName,
      lastInitial: students.lastInitial,
      gradeBand: students.gradeBand,
      subjects: students.subjects,
      status: students.status,
      relationship: studentGuardians.relationship,
      isPrimary: studentGuardians.isPrimary,
    })
    .from(studentGuardians)
    .innerJoin(students, eq(students.id, studentGuardians.studentId))
    .where(
      and(
        eq(students.workspaceId, membership.workspaceId),
        eq(students.status, "active"),
        eq(studentGuardians.userId, session.user.id),
      ),
    )
    .orderBy(students.firstName, students.lastInitial);

  response.json({ students: rows.map(toSharedStudent) });
});

portalRouter.get("/portal/students/:studentId", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["parent"]);
  const studentId = studentIdSchema.parse(request.params.studentId);

  const [row] = await db
    .select({
      id: students.id,
      firstName: students.firstName,
      lastInitial: students.lastInitial,
      gradeBand: students.gradeBand,
      subjects: students.subjects,
      status: students.status,
      relationship: studentGuardians.relationship,
      isPrimary: studentGuardians.isPrimary,
    })
    .from(studentGuardians)
    .innerJoin(students, eq(students.id, studentGuardians.studentId))
    .where(
      and(
        eq(students.workspaceId, membership.workspaceId),
        eq(students.id, studentId),
        eq(students.status, "active"),
        eq(studentGuardians.userId, session.user.id),
      ),
    )
    .limit(1);

  if (!row) {
    throw notFound("Student not found.");
  }

  response.json({ student: toSharedStudent(row) });
});

portalRouter.get("/portal/lessons", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["parent"]);
  const query = lessonQuerySchema.parse(request.query);
  const conditions = [
    eq(lessons.workspaceId, membership.workspaceId),
    eq(studentGuardians.userId, session.user.id),
    eq(students.status, "active"),
  ];

  if (query.studentId) {
    conditions.push(eq(lessons.studentId, query.studentId));
  }

  const rows = await db
    .select({
      id: lessons.id,
      studentId: lessons.studentId,
      studentFirstName: students.firstName,
      studentLastInitial: students.lastInitial,
      startsAt: lessons.startsAt,
      endsAt: lessons.endsAt,
      timezone: lessons.timezone,
      status: lessons.status,
      mode: lessons.mode,
      location: lessons.location,
      sharedSummary: lessons.sharedSummary,
      homework: lessons.homework,
    })
    .from(lessons)
    .innerJoin(students, eq(students.id, lessons.studentId))
    .innerJoin(studentGuardians, eq(studentGuardians.studentId, students.id))
    .where(and(...conditions))
    .orderBy(desc(lessons.startsAt))
    .limit(100);

  response.json({ lessons: rows });
});

portalRouter.get("/portal/invoices", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["parent"]);
  response.json({
    invoices: await listParentInvoices(membership.workspaceId, session.user.id),
  });
});

portalRouter.post(
  "/portal/invoices/:invoiceId/checkout",
  rateLimitByUser({ name: "checkout", points: 10, windowSeconds: 60 }),
  async (request, response) => {
    const { session, membership } = await requireWorkspaceAccess(request, ["parent"]);
    const invoiceId = invoiceIdSchema.parse(request.params.invoiceId);
    const invoice = await getParentInvoice(membership.workspaceId, session.user.id, invoiceId);

    if (!invoice) {
      throw notFound("Invoice not found.");
    }

    if (invoice.status !== "open" && invoice.status !== "overdue") {
      throw new AppError(409, "INVOICE_NOT_PAYABLE", "This invoice is not payable.");
    }

    const checkout = await createInvoiceCheckoutSession({
      invoiceId: invoice.id,
      workspaceId: membership.workspaceId,
      invoiceNumber: invoice.number,
      totalCents: invoice.totalCents,
      parentEmail: session.user.email,
    });

    await setInvoiceCheckoutSession(invoice.id, checkout.id);
    response.json({ url: checkout.url });
  },
);
