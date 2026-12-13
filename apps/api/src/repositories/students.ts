import { and, desc, eq, lt, or } from "drizzle-orm";
import { db, students, studentGuardians, user } from "@tutordesk/db";
import { z } from "zod";
import { AppError } from "../lib/errors";

export type StudentRow = typeof students.$inferSelect;

export type CreateStudentValues = {
  firstName: string;
  lastInitial: string;
  gradeBand?: string | null;
  subjects: string[];
  defaultRateCents: number;
  primaryTutorId: string;
  privateNotes?: string | null;
};

export type UpdateStudentValues = Partial<CreateStudentValues>;

export type LinkGuardianValues = {
  userId: string;
  relationship: string;
  isPrimary: boolean;
  receivesInvoices: boolean;
};

const cursorSchema = z.object({
  createdAt: z.string().datetime(),
  id: z.string().uuid(),
});

function encodeCursor(value: z.infer<typeof cursorSchema>): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function decodeCursor(value: string): z.infer<typeof cursorSchema> {
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as unknown;
    return cursorSchema.parse(parsed);
  } catch {
    throw new AppError(400, "INVALID_CURSOR", "The cursor is invalid.");
  }
}

export async function listStudents(
  workspaceId: string,
  options: {
    status: "active" | "archived" | "all";
    limit: number;
    cursor?: string;
  },
) {
  const conditions = [eq(students.workspaceId, workspaceId)];

  if (options.status !== "all") {
    conditions.push(eq(students.status, options.status));
  }

  if (options.cursor) {
    const cursor = decodeCursor(options.cursor);
    const cursorDate = new Date(cursor.createdAt);
    const cursorCondition = or(
      lt(students.createdAt, cursorDate),
      and(eq(students.createdAt, cursorDate), lt(students.id, cursor.id)),
    );
    if (cursorCondition) {
      conditions.push(cursorCondition);
    }
  }

  const rows = await db
    .select()
    .from(students)
    .where(and(...conditions))
    .orderBy(desc(students.createdAt), desc(students.id))
    .limit(options.limit + 1);

  const hasMore = rows.length > options.limit;
  const data = hasMore ? rows.slice(0, options.limit) : rows;
  const last = data.at(-1);

  return {
    data,
    nextCursor:
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id })
        : null,
  };
}

export async function getStudent(workspaceId: string, studentId: string) {
  const [student] = await db
    .select()
    .from(students)
    .where(and(eq(students.workspaceId, workspaceId), eq(students.id, studentId)))
    .limit(1);

  return student ?? null;
}

export async function createStudent(workspaceId: string, values: CreateStudentValues) {
  const [student] = await db
    .insert(students)
    .values({
      workspaceId,
      ...values,
    })
    .returning();

  if (!student) {
    throw new AppError(500, "CREATE_FAILED", "Student creation failed.");
  }

  return student;
}

export async function updateStudent(
  workspaceId: string,
  studentId: string,
  values: UpdateStudentValues,
) {
  const [student] = await db
    .update(students)
    .set({
      ...values,
      updatedAt: new Date(),
    })
    .where(and(eq(students.workspaceId, workspaceId), eq(students.id, studentId)))
    .returning();

  return student ?? null;
}

export async function archiveStudent(workspaceId: string, studentId: string) {
  const [student] = await db
    .update(students)
    .set({ status: "archived", updatedAt: new Date() })
    .where(and(eq(students.workspaceId, workspaceId), eq(students.id, studentId)))
    .returning();

  return student ?? null;
}

export async function listGuardians(workspaceId: string, studentId: string) {
  return db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      relationship: studentGuardians.relationship,
      isPrimary: studentGuardians.isPrimary,
      receivesInvoices: studentGuardians.receivesInvoices,
    })
    .from(studentGuardians)
    .innerJoin(user, eq(user.id, studentGuardians.userId))
    .innerJoin(students, eq(students.id, studentGuardians.studentId))
    .where(and(eq(students.workspaceId, workspaceId), eq(students.id, studentId)))
    .orderBy(desc(studentGuardians.isPrimary), desc(studentGuardians.createdAt));
}

export async function linkGuardian(
  workspaceId: string,
  studentId: string,
  values: LinkGuardianValues,
) {
  return db.transaction(async (tx) => {
    const [student] = await tx
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.workspaceId, workspaceId), eq(students.id, studentId)))
      .limit(1);

    if (!student) {
      return null;
    }

    if (values.isPrimary) {
      await tx
        .update(studentGuardians)
        .set({ isPrimary: false })
        .where(eq(studentGuardians.studentId, studentId));
    }

    const [link] = await tx
      .insert(studentGuardians)
      .values({
        studentId,
        userId: values.userId,
        relationship: values.relationship,
        isPrimary: values.isPrimary,
        receivesInvoices: values.receivesInvoices,
      })
      .onConflictDoUpdate({
        target: [studentGuardians.studentId, studentGuardians.userId],
        set: {
          relationship: values.relationship,
          isPrimary: values.isPrimary,
          receivesInvoices: values.receivesInvoices,
        },
      })
      .returning();

    return link ?? null;
  });
}

export async function unlinkGuardian(workspaceId: string, studentId: string, userId: string) {
  return db.transaction(async (tx) => {
    const [student] = await tx
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.workspaceId, workspaceId), eq(students.id, studentId)))
      .limit(1);

    if (!student) {
      return false;
    }

    const deleted = await tx
      .delete(studentGuardians)
      .where(and(eq(studentGuardians.studentId, studentId), eq(studentGuardians.userId, userId)))
      .returning({ id: studentGuardians.id });

    return deleted.length > 0;
  });
}
