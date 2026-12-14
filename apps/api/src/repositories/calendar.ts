import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { calendarTokens, db, lessons, studentGuardians, students } from "@tutordesk/db";

export type CalendarScope = "tutor" | "parent";

export function generateCalendarToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashCalendarToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createCalendarToken(input: {
  workspaceId: string;
  userId: string;
  scope: CalendarScope;
  tokenHash: string;
}) {
  return db.transaction(async (tx) => {
    await tx
      .update(calendarTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(calendarTokens.workspaceId, input.workspaceId),
          eq(calendarTokens.userId, input.userId),
          eq(calendarTokens.scope, input.scope),
          isNull(calendarTokens.revokedAt),
        ),
      );

    const [token] = await tx.insert(calendarTokens).values(input).returning();

    if (!token) {
      throw new Error("Calendar token creation failed.");
    }

    return token;
  });
}

export async function revokeCalendarTokens(workspaceId: string, userId: string) {
  await db
    .update(calendarTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(calendarTokens.workspaceId, workspaceId),
        eq(calendarTokens.userId, userId),
        isNull(calendarTokens.revokedAt),
      ),
    );
}

export async function findCalendarToken(tokenHash: string) {
  const [row] = await db
    .select()
    .from(calendarTokens)
    .where(eq(calendarTokens.tokenHash, tokenHash))
    .limit(1);

  return row ?? null;
}

export async function touchCalendarToken(tokenId: string) {
  await db
    .update(calendarTokens)
    .set({ lastUsedAt: new Date() })
    .where(eq(calendarTokens.id, tokenId));
}

export async function listTutorFeedLessons(input: {
  workspaceId: string;
  tutorUserId: string;
  from: Date;
  to: Date;
}) {
  return db
    .select({
      id: lessons.id,
      firstName: students.firstName,
      lastInitial: students.lastInitial,
      startsAt: lessons.startsAt,
      endsAt: lessons.endsAt,
      mode: lessons.mode,
      location: lessons.location,
    })
    .from(lessons)
    .innerJoin(students, eq(students.id, lessons.studentId))
    .where(
      and(
        eq(lessons.workspaceId, input.workspaceId),
        eq(lessons.tutorUserId, input.tutorUserId),
        or(eq(lessons.status, "scheduled"), eq(lessons.status, "completed")),
        gte(lessons.endsAt, input.from),
        lte(lessons.startsAt, input.to),
      ),
    )
    .orderBy(asc(lessons.startsAt));
}

export async function listParentFeedLessons(input: {
  workspaceId: string;
  parentUserId: string;
  from: Date;
  to: Date;
}) {
  return db
    .select({
      id: lessons.id,
      firstName: students.firstName,
      lastInitial: students.lastInitial,
      startsAt: lessons.startsAt,
      endsAt: lessons.endsAt,
      mode: lessons.mode,
      location: lessons.location,
    })
    .from(lessons)
    .innerJoin(students, eq(students.id, lessons.studentId))
    .innerJoin(studentGuardians, eq(studentGuardians.studentId, students.id))
    .where(
      and(
        eq(lessons.workspaceId, input.workspaceId),
        eq(studentGuardians.userId, input.parentUserId),
        eq(students.status, "active"),
        or(eq(lessons.status, "scheduled"), eq(lessons.status, "completed")),
        gte(lessons.endsAt, input.from),
        lte(lessons.startsAt, input.to),
      ),
    )
    .orderBy(asc(lessons.startsAt));
}
