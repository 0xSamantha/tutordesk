import { and, desc, eq, gte, lte, lt, or } from "drizzle-orm";
import { auditEvents, db, user } from "@tutordesk/db";
import { z } from "zod";
import { AppError } from "../lib/errors";

export async function recordAuditEvent(input: {
  workspaceId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
}) {
  await db.insert(auditEvents).values({
    workspaceId: input.workspaceId,
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata ?? {},
    ip: input.ip ?? null,
    userAgent: input.userAgent ?? null,
  });
}

const cursorSchema = z.object({
  createdAt: z.string().datetime(),
  id: z.string().uuid(),
});

function encodeCursor(value: z.infer<typeof cursorSchema>): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function decodeCursor(value: string): z.infer<typeof cursorSchema> {
  try {
    return cursorSchema.parse(
      JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as unknown,
    );
  } catch {
    throw new AppError(400, "INVALID_CURSOR", "The cursor is invalid.");
  }
}

export async function listAuditEvents(
  workspaceId: string,
  options: {
    limit: number;
    cursor?: string;
    action?: string;
    entityType?: string;
    from?: string;
    to?: string;
  },
) {
  const conditions = [eq(auditEvents.workspaceId, workspaceId)];

  if (options.action) {
    conditions.push(eq(auditEvents.action, options.action));
  }
  if (options.entityType) {
    conditions.push(eq(auditEvents.entityType, options.entityType));
  }
  if (options.from) {
    conditions.push(gte(auditEvents.createdAt, new Date(options.from)));
  }
  if (options.to) {
    conditions.push(lte(auditEvents.createdAt, new Date(options.to)));
  }
  if (options.cursor) {
    const cursor = decodeCursor(options.cursor);
    const cursorDate = new Date(cursor.createdAt);
    const cursorCondition = or(
      lt(auditEvents.createdAt, cursorDate),
      and(eq(auditEvents.createdAt, cursorDate), lt(auditEvents.id, cursor.id)),
    );
    if (cursorCondition) conditions.push(cursorCondition);
  }

  const rows = await db
    .select({
      id: auditEvents.id,
      action: auditEvents.action,
      entityType: auditEvents.entityType,
      entityId: auditEvents.entityId,
      metadata: auditEvents.metadata,
      ip: auditEvents.ip,
      userAgent: auditEvents.userAgent,
      createdAt: auditEvents.createdAt,
      actorUserId: auditEvents.actorUserId,
      actorName: user.name,
      actorEmail: user.email,
    })
    .from(auditEvents)
    .leftJoin(user, eq(user.id, auditEvents.actorUserId))
    .where(and(...conditions))
    .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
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
