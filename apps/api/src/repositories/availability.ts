import { and, asc, eq, gte, gt, isNull, lt, lte, ne, or } from "drizzle-orm";
import { availabilityExceptions, availabilityRules, db } from "@tutordesk/db";
import { AppError } from "../lib/errors";

export type AvailabilityRuleRow = typeof availabilityRules.$inferSelect;
export type AvailabilityExceptionRow = typeof availabilityExceptions.$inferSelect;

export async function listAvailability(workspaceId: string, tutorUserId: string) {
  const rules = await db
    .select()
    .from(availabilityRules)
    .where(
      and(
        eq(availabilityRules.workspaceId, workspaceId),
        eq(availabilityRules.tutorUserId, tutorUserId),
      ),
    )
    .orderBy(asc(availabilityRules.weekday), asc(availabilityRules.startTime));

  const exceptions = await db
    .select()
    .from(availabilityExceptions)
    .where(
      and(
        eq(availabilityExceptions.workspaceId, workspaceId),
        eq(availabilityExceptions.tutorUserId, tutorUserId),
      ),
    )
    .orderBy(asc(availabilityExceptions.date), asc(availabilityExceptions.startTime));

  return { rules, exceptions };
}

export async function getAvailabilityRule(
  workspaceId: string,
  tutorUserId: string,
  ruleId: string,
) {
  const [rule] = await db
    .select()
    .from(availabilityRules)
    .where(
      and(
        eq(availabilityRules.workspaceId, workspaceId),
        eq(availabilityRules.tutorUserId, tutorUserId),
        eq(availabilityRules.id, ruleId),
      ),
    )
    .limit(1);

  return rule ?? null;
}

export async function findOverlappingRule(input: {
  workspaceId: string;
  tutorUserId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  excludeRuleId?: string;
}) {
  const conditions = [
    eq(availabilityRules.workspaceId, input.workspaceId),
    eq(availabilityRules.tutorUserId, input.tutorUserId),
    eq(availabilityRules.weekday, input.weekday),
    lt(availabilityRules.startTime, input.endTime),
    gt(availabilityRules.endTime, input.startTime),
  ];

  if (input.excludeRuleId) {
    conditions.push(ne(availabilityRules.id, input.excludeRuleId));
  }

  if (input.effectiveFrom) {
    const overlapEnd = or(
      isNull(availabilityRules.effectiveTo),
      gte(availabilityRules.effectiveTo, input.effectiveFrom),
    );
    if (overlapEnd) conditions.push(overlapEnd);
  }

  if (input.effectiveTo) {
    const overlapStart = or(
      isNull(availabilityRules.effectiveFrom),
      lte(availabilityRules.effectiveFrom, input.effectiveTo),
    );
    if (overlapStart) conditions.push(overlapStart);
  }

  const [rule] = await db
    .select({ id: availabilityRules.id })
    .from(availabilityRules)
    .where(and(...conditions))
    .limit(1);

  return rule ?? null;
}

export async function createAvailabilityRule(input: {
  workspaceId: string;
  tutorUserId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  timezone: string;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
}) {
  const [rule] = await db.insert(availabilityRules).values(input).returning();

  if (!rule) {
    throw new AppError(500, "AVAILABILITY_CREATE_FAILED", "Availability rule creation failed.");
  }

  return rule;
}

export async function updateAvailabilityRule(
  workspaceId: string,
  tutorUserId: string,
  ruleId: string,
  values: {
    weekday: number;
    startTime: string;
    endTime: string;
    timezone: string;
    effectiveFrom: string | null;
    effectiveTo: string | null;
  },
) {
  const [rule] = await db
    .update(availabilityRules)
    .set(values)
    .where(
      and(
        eq(availabilityRules.workspaceId, workspaceId),
        eq(availabilityRules.tutorUserId, tutorUserId),
        eq(availabilityRules.id, ruleId),
      ),
    )
    .returning();

  return rule ?? null;
}

export async function deleteAvailabilityRule(
  workspaceId: string,
  tutorUserId: string,
  ruleId: string,
) {
  const deleted = await db
    .delete(availabilityRules)
    .where(
      and(
        eq(availabilityRules.workspaceId, workspaceId),
        eq(availabilityRules.tutorUserId, tutorUserId),
        eq(availabilityRules.id, ruleId),
      ),
    )
    .returning({ id: availabilityRules.id });

  return deleted.length > 0;
}

export async function createAvailabilityException(input: {
  workspaceId: string;
  tutorUserId: string;
  date: string;
  startTime?: string | null;
  endTime?: string | null;
  kind: "unavailable" | "available";
  reason?: string | null;
}) {
  const [exception] = await db.insert(availabilityExceptions).values(input).returning();

  if (!exception) {
    throw new AppError(
      500,
      "AVAILABILITY_EXCEPTION_CREATE_FAILED",
      "Availability exception creation failed.",
    );
  }

  return exception;
}

export async function deleteAvailabilityException(
  workspaceId: string,
  tutorUserId: string,
  exceptionId: string,
) {
  const deleted = await db
    .delete(availabilityExceptions)
    .where(
      and(
        eq(availabilityExceptions.workspaceId, workspaceId),
        eq(availabilityExceptions.tutorUserId, tutorUserId),
        eq(availabilityExceptions.id, exceptionId),
      ),
    )
    .returning({ id: availabilityExceptions.id });

  return deleted.length > 0;
}
