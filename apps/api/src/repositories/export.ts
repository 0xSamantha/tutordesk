import { and, eq, inArray } from "drizzle-orm";
import {
  account,
  auditEvents,
  availabilityExceptions,
  availabilityRules,
  calendarTokens,
  db,
  invoiceLineItems,
  invoices,
  lessonReminders,
  lessonSeries,
  lessons,
  memberships,
  notificationLog,
  payments,
  session,
  studentGuardians,
  students,
  user,
  workspaces,
} from "@tutordesk/db";

export async function exportWorkspace(workspaceId: string) {
  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!workspace) return null;

  const memberRows = await db
    .select({
      role: memberships.role,
      status: memberships.status,
      userId: user.id,
      name: user.name,
      email: user.email,
      timezone: user.timezone,
    })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.workspaceId, workspaceId));

  const studentRows = await db.select().from(students).where(eq(students.workspaceId, workspaceId));

  const guardianRows = await db
    .select({
      studentId: studentGuardians.studentId,
      userId: studentGuardians.userId,
      relationship: studentGuardians.relationship,
      isPrimary: studentGuardians.isPrimary,
      receivesInvoices: studentGuardians.receivesInvoices,
    })
    .from(studentGuardians)
    .innerJoin(students, eq(students.id, studentGuardians.studentId))
    .where(eq(students.workspaceId, workspaceId));

  const availabilityRuleRows = await db
    .select()
    .from(availabilityRules)
    .where(eq(availabilityRules.workspaceId, workspaceId));

  const availabilityExceptionRows = await db
    .select()
    .from(availabilityExceptions)
    .where(eq(availabilityExceptions.workspaceId, workspaceId));

  const seriesRows = await db
    .select()
    .from(lessonSeries)
    .where(eq(lessonSeries.workspaceId, workspaceId));

  const lessonRows = await db.select().from(lessons).where(eq(lessons.workspaceId, workspaceId));

  const invoiceRows = await db.select().from(invoices).where(eq(invoices.workspaceId, workspaceId));

  const invoiceIds = invoiceRows.map((invoice) => invoice.id);
  const lineItemRows =
    invoiceIds.length > 0
      ? await db
          .select()
          .from(invoiceLineItems)
          .where(inArray(invoiceLineItems.invoiceId, invoiceIds))
      : [];
  const paymentRows =
    invoiceIds.length > 0
      ? await db.select().from(payments).where(inArray(payments.invoiceId, invoiceIds))
      : [];

  const auditRows = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.workspaceId, workspaceId));
  const notificationRows = await db
    .select()
    .from(notificationLog)
    .where(eq(notificationLog.workspaceId, workspaceId));
  const reminderRows = await db
    .select()
    .from(lessonReminders)
    .where(eq(lessonReminders.workspaceId, workspaceId));

  return {
    exportedAt: new Date().toISOString(),
    workspace,
    members: memberRows,
    students: studentRows,
    guardians: guardianRows,
    availabilityRules: availabilityRuleRows,
    availabilityExceptions: availabilityExceptionRows,
    lessonSeries: seriesRows,
    lessons: lessonRows,
    invoices: invoiceRows,
    invoiceLineItems: lineItemRows,
    payments: paymentRows,
    auditEvents: auditRows,
    notificationLog: notificationRows,
    lessonReminders: reminderRows,
  };
}

export async function exportParentData(input: { workspaceId: string; userId: string }) {
  const [profile] = await db
    .select({ id: user.id, name: user.name, email: user.email, timezone: user.timezone })
    .from(user)
    .where(eq(user.id, input.userId))
    .limit(1);

  const [membership] = await db
    .select({ workspaceId: memberships.workspaceId, role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.workspaceId, input.workspaceId),
        eq(memberships.userId, input.userId),
        eq(memberships.status, "active"),
      ),
    )
    .limit(1);

  const studentRows = await db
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
        eq(students.workspaceId, input.workspaceId),
        eq(students.status, "active"),
        eq(studentGuardians.userId, input.userId),
      ),
    );

  const lessonRows = await db
    .select({
      id: lessons.id,
      studentId: lessons.studentId,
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
    .where(
      and(
        eq(lessons.workspaceId, input.workspaceId),
        eq(studentGuardians.userId, input.userId),
        eq(students.status, "active"),
      ),
    );

  const invoiceRows = await db
    .select()
    .from(invoices)
    .where(
      and(eq(invoices.workspaceId, input.workspaceId), eq(invoices.parentUserId, input.userId)),
    );

  const invoiceIds = invoiceRows.map((invoice) => invoice.id);
  const lineItemRows =
    invoiceIds.length > 0
      ? await db
          .select()
          .from(invoiceLineItems)
          .where(inArray(invoiceLineItems.invoiceId, invoiceIds))
      : [];
  const paymentRows =
    invoiceIds.length > 0
      ? await db.select().from(payments).where(inArray(payments.invoiceId, invoiceIds))
      : [];

  return {
    exportedAt: new Date().toISOString(),
    profile,
    memberships: membership ? [membership] : [],
    students: studentRows,
    lessons: lessonRows,
    invoices: invoiceRows,
    invoiceLineItems: lineItemRows,
    payments: paymentRows,
  };
}

export async function anonymizeParentAccount(input: { workspaceId: string; userId: string }) {
  return db.transaction(async (tx) => {
    await tx.delete(studentGuardians).where(eq(studentGuardians.userId, input.userId));

    await tx
      .update(memberships)
      .set({ status: "revoked" })
      .where(
        and(eq(memberships.workspaceId, input.workspaceId), eq(memberships.userId, input.userId)),
      );

    await tx.delete(calendarTokens).where(eq(calendarTokens.userId, input.userId));
    await tx.delete(session).where(eq(session.userId, input.userId));
    await tx.delete(account).where(eq(account.userId, input.userId));

    await tx
      .update(user)
      .set({
        name: "Deleted parent",
        email: `deleted+${input.userId}@tutordesk.invalid`,
        image: null,
        updatedAt: new Date(),
      })
      .where(eq(user.id, input.userId));

    return true;
  });
}
