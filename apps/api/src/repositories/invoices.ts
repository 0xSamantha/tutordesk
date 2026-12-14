import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  db,
  invoiceLineItems,
  invoices,
  lessons,
  payments,
  studentGuardians,
  students,
  user,
  workspaces,
} from "@tutordesk/db";
import { formatInTimeZone } from "@tutordesk/shared";
import { AppError } from "../lib/errors";

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export async function listEligibleLessons(workspaceId: string, parentUserId: string) {
  return db
    .select({
      id: lessons.id,
      studentId: lessons.studentId,
      studentFirstName: students.firstName,
      studentLastInitial: students.lastInitial,
      startsAt: lessons.startsAt,
      endsAt: lessons.endsAt,
      timezone: lessons.timezone,
      status: lessons.status,
      rateCents: lessons.rateCents,
    })
    .from(lessons)
    .innerJoin(students, eq(students.id, lessons.studentId))
    .innerJoin(studentGuardians, eq(studentGuardians.studentId, students.id))
    .where(
      and(
        eq(lessons.workspaceId, workspaceId),
        eq(studentGuardians.userId, parentUserId),
        isNull(lessons.invoiceId),
        or(
          eq(lessons.status, "completed"),
          and(eq(lessons.status, "no_show"), eq(lessons.billable, true)),
        ),
      ),
    )
    .orderBy(asc(lessons.startsAt));
}

export async function listInvoices(workspaceId: string) {
  return db
    .select({
      id: invoices.id,
      number: invoices.number,
      status: invoices.status,
      issueDate: invoices.issueDate,
      dueDate: invoices.dueDate,
      totalCents: invoices.totalCents,
      amountPaidCents: invoices.amountPaidCents,
      parentUserId: invoices.parentUserId,
      parentName: user.name,
      parentEmail: user.email,
      createdAt: invoices.createdAt,
    })
    .from(invoices)
    .innerJoin(user, eq(user.id, invoices.parentUserId))
    .where(eq(invoices.workspaceId, workspaceId))
    .orderBy(sql`${invoices.createdAt} desc`);
}

export async function getInvoice(workspaceId: string, invoiceId: string) {
  const [row] = await db
    .select({
      invoice: invoices,
      parentName: user.name,
      parentEmail: user.email,
      workspaceName: workspaces.name,
    })
    .from(invoices)
    .innerJoin(user, eq(user.id, invoices.parentUserId))
    .innerJoin(workspaces, eq(workspaces.id, invoices.workspaceId))
    .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)))
    .limit(1);

  if (!row) return null;

  const items = await db
    .select()
    .from(invoiceLineItems)
    .where(eq(invoiceLineItems.invoiceId, invoiceId))
    .orderBy(asc(invoiceLineItems.sortOrder));

  return { ...row, items };
}

export async function listParentInvoices(workspaceId: string, parentUserId: string) {
  return db
    .select({
      id: invoices.id,
      number: invoices.number,
      status: invoices.status,
      issueDate: invoices.issueDate,
      dueDate: invoices.dueDate,
      totalCents: invoices.totalCents,
      amountPaidCents: invoices.amountPaidCents,
      paidAt: invoices.paidAt,
      createdAt: invoices.createdAt,
    })
    .from(invoices)
    .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.parentUserId, parentUserId)))
    .orderBy(sql`${invoices.createdAt} desc`);
}

export async function createInvoice(input: {
  workspaceId: string;
  parentUserId: string;
  lessonIds: string[];
}) {
  return db.transaction(async (tx) => {
    const [workspace] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId))
      .for("update")
      .limit(1);

    if (!workspace) {
      throw new AppError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
    }

    const eligible = await tx
      .select({
        id: lessons.id,
        studentFirstName: students.firstName,
        studentLastInitial: students.lastInitial,
        startsAt: lessons.startsAt,
        rateCents: lessons.rateCents,
      })
      .from(lessons)
      .innerJoin(students, eq(students.id, lessons.studentId))
      .innerJoin(studentGuardians, eq(studentGuardians.studentId, students.id))
      .where(
        and(
          eq(lessons.workspaceId, input.workspaceId),
          eq(studentGuardians.userId, input.parentUserId),
          inArray(lessons.id, input.lessonIds),
          isNull(lessons.invoiceId),
          or(
            eq(lessons.status, "completed"),
            and(eq(lessons.status, "no_show"), eq(lessons.billable, true)),
          ),
        ),
      )
      .orderBy(asc(lessons.startsAt))
      .for("update");

    if (eligible.length !== input.lessonIds.length) {
      throw new AppError(
        409,
        "INVOICE_LESSONS_INVALID",
        "One or more lessons are not eligible for this guardian.",
      );
    }

    const [countRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(invoices)
      .where(eq(invoices.workspaceId, input.workspaceId));

    const number = `${workspace.invoicePrefix}-${String((countRow?.count ?? 0) + 1).padStart(4, "0")}`;
    const issueDate = isoDate(new Date());
    const dueDate = isoDate(addDays(new Date(), workspace.paymentTermsDays));
    const subtotalCents = eligible.reduce((total, lesson) => total + lesson.rateCents, 0);

    const [invoice] = await tx
      .insert(invoices)
      .values({
        workspaceId: input.workspaceId,
        parentUserId: input.parentUserId,
        number,
        status: "open",
        issueDate,
        dueDate,
        subtotalCents,
        totalCents: subtotalCents,
      })
      .returning();

    if (!invoice) {
      throw new AppError(500, "INVOICE_CREATE_FAILED", "Invoice creation failed.");
    }

    await tx.insert(invoiceLineItems).values(
      eligible.map((lesson, index) => ({
        invoiceId: invoice.id,
        lessonId: lesson.id,
        description: `${lesson.studentFirstName} ${lesson.studentLastInitial}. — ${formatInTimeZone(
          lesson.startsAt,
          workspace.timezone,
          { month: "short", day: "numeric" },
        )}`,
        quantity: 1,
        unitAmountCents: lesson.rateCents,
        amountCents: lesson.rateCents,
        sortOrder: index,
      })),
    );

    await tx
      .update(lessons)
      .set({ invoiceId: invoice.id, updatedAt: new Date() })
      .where(inArray(lessons.id, input.lessonIds));

    return invoice;
  });
}

export async function voidInvoice(workspaceId: string, invoiceId: string) {
  return db.transaction(async (tx) => {
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)))
      .for("update")
      .limit(1);

    if (!invoice) return null;
    if (invoice.status === "paid") {
      throw new AppError(409, "INVOICE_PAID", "Paid invoices cannot be voided.");
    }
    if (invoice.status === "void") return invoice;

    const [voided] = await tx
      .update(invoices)
      .set({ status: "void", voidedAt: new Date(), updatedAt: new Date() })
      .where(eq(invoices.id, invoiceId))
      .returning();

    await tx
      .update(lessons)
      .set({ invoiceId: null, updatedAt: new Date() })
      .where(eq(lessons.invoiceId, invoiceId));

    return voided ?? invoice;
  });
}

export async function markInvoicePaidManual(input: {
  workspaceId: string;
  invoiceId: string;
  note: string | null;
}) {
  return db.transaction(async (tx) => {
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.workspaceId, input.workspaceId), eq(invoices.id, input.invoiceId)))
      .for("update")
      .limit(1);

    if (!invoice) return null;
    if (invoice.status === "void") {
      throw new AppError(409, "INVOICE_VOID", "Void invoices cannot be paid.");
    }
    if (invoice.status === "paid") return invoice;

    const now = new Date();
    await tx.insert(payments).values({
      invoiceId: invoice.id,
      provider: "manual",
      amountCents: invoice.totalCents,
      status: "succeeded",
      paidAt: now,
    });

    const [paid] = await tx
      .update(invoices)
      .set({
        status: "paid",
        amountPaidCents: invoice.totalCents,
        paidAt: now,
        notes: input.note,
        updatedAt: now,
      })
      .where(eq(invoices.id, invoice.id))
      .returning();

    return paid ?? invoice;
  });
}

export async function markInvoicePaidFromStripe(input: {
  workspaceId: string;
  invoiceId: string;
  amountCents: number;
  paymentIntentId: string;
}) {
  return db.transaction(async (tx) => {
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.workspaceId, input.workspaceId), eq(invoices.id, input.invoiceId)))
      .for("update")
      .limit(1);

    if (!invoice) return null;
    if (invoice.status === "void") {
      throw new AppError(409, "INVOICE_VOID", "Void invoices cannot be paid.");
    }
    if (invoice.status === "paid") return { invoice, alreadyPaid: true };
    if (invoice.totalCents !== input.amountCents) {
      throw new AppError(
        409,
        "INVOICE_AMOUNT_MISMATCH",
        "Payment amount does not match the invoice.",
      );
    }

    const now = new Date();
    await tx
      .insert(payments)
      .values({
        invoiceId: invoice.id,
        provider: "stripe",
        providerPaymentId: input.paymentIntentId,
        amountCents: input.amountCents,
        status: "succeeded",
        paidAt: now,
      })
      .onConflictDoNothing({ target: payments.providerPaymentId });

    const [paid] = await tx
      .update(invoices)
      .set({
        status: "paid",
        amountPaidCents: invoice.totalCents,
        paidAt: now,
        stripePaymentIntentId: input.paymentIntentId,
        updatedAt: now,
      })
      .where(eq(invoices.id, invoice.id))
      .returning();

    return { invoice: paid ?? invoice, alreadyPaid: false };
  });
}

export async function setInvoiceCheckoutSession(invoiceId: string, sessionId: string) {
  await db
    .update(invoices)
    .set({ stripeCheckoutSessionId: sessionId, updatedAt: new Date() })
    .where(eq(invoices.id, invoiceId));
}

export async function getParentInvoice(
  workspaceId: string,
  parentUserId: string,
  invoiceId: string,
) {
  const [row] = await db
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.workspaceId, workspaceId),
        eq(invoices.parentUserId, parentUserId),
        eq(invoices.id, invoiceId),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function markInvoiceRefundedByPaymentIntent(paymentIntentId: string) {
  return db.transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.providerPaymentId, paymentIntentId))
      .limit(1);

    if (!payment) return null;

    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(eq(invoices.id, payment.invoiceId))
      .for("update")
      .limit(1);

    if (!invoice) return null;

    await tx.update(payments).set({ status: "refunded" }).where(eq(payments.id, payment.id));

    const [voided] = await tx
      .update(invoices)
      .set({ status: "void", voidedAt: new Date(), updatedAt: new Date() })
      .where(eq(invoices.id, invoice.id))
      .returning();

    await tx
      .update(lessons)
      .set({ invoiceId: null, updatedAt: new Date() })
      .where(eq(lessons.invoiceId, invoice.id));

    return voided ?? invoice;
  });
}
