import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db, invites, memberships, user, workspaces } from "@tutordesk/db";
import { AppError } from "../lib/errors";

export type InviteRow = typeof invites.$inferSelect;

export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function findPendingInviteByEmail(workspaceId: string, email: string) {
  const [invite] = await db
    .select()
    .from(invites)
    .where(
      and(
        eq(invites.workspaceId, workspaceId),
        eq(invites.email, email),
        isNull(invites.acceptedAt),
        gt(invites.expiresAt, new Date()),
      ),
    )
    .limit(1);

  return invite ?? null;
}

export async function createInvite(input: {
  workspaceId: string;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  invitedBy: string;
}) {
  const [invite] = await db
    .insert(invites)
    .values({
      workspaceId: input.workspaceId,
      email: input.email,
      role: "parent",
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      invitedBy: input.invitedBy,
    })
    .returning();

  if (!invite) {
    throw new AppError(500, "INVITE_FAILED", "Invitation creation failed.");
  }

  return invite;
}

export async function deleteInvite(inviteId: string) {
  await db.delete(invites).where(eq(invites.id, inviteId));
}

export async function listInvites(workspaceId: string) {
  return db
    .select({
      id: invites.id,
      email: invites.email,
      role: invites.role,
      expiresAt: invites.expiresAt,
      acceptedAt: invites.acceptedAt,
      createdAt: invites.createdAt,
      inviterName: user.name,
    })
    .from(invites)
    .innerJoin(user, eq(user.id, invites.invitedBy))
    .where(eq(invites.workspaceId, workspaceId))
    .orderBy(desc(invites.createdAt));
}

export async function findInviteByTokenHash(tokenHash: string) {
  const [row] = await db
    .select({
      invite: invites,
      workspaceName: workspaces.name,
      workspaceId: workspaces.id,
      inviterName: user.name,
    })
    .from(invites)
    .innerJoin(workspaces, eq(workspaces.id, invites.workspaceId))
    .innerJoin(user, eq(user.id, invites.invitedBy))
    .where(eq(invites.tokenHash, tokenHash))
    .limit(1);

  return row ?? null;
}

export async function acceptInvite(inviteId: string, userId: string) {
  return db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(invites)
      .where(and(eq(invites.id, inviteId), isNull(invites.acceptedAt)))
      .for("update")
      .limit(1);

    if (!invite) {
      return { kind: "used" } as const;
    }

    if (invite.expiresAt <= new Date()) {
      return { kind: "expired" } as const;
    }

    await tx.insert(memberships).values({
      workspaceId: invite.workspaceId,
      userId,
      role: invite.role,
      status: "active",
    });

    await tx.update(invites).set({ acceptedAt: new Date() }).where(eq(invites.id, inviteId));

    return { kind: "accepted", invite } as const;
  });
}

export async function findMemberByEmail(workspaceId: string, email: string) {
  const [row] = await db
    .select({ id: memberships.id, role: memberships.role })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(
      and(
        eq(memberships.workspaceId, workspaceId),
        eq(memberships.status, "active"),
        sql`lower(${user.email}) = ${email}`,
      ),
    )
    .limit(1);

  return row ?? null;
}
