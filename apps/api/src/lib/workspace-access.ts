import type { Request } from "express";
import { and, eq } from "drizzle-orm";
import { db, memberships, user, workspaces } from "@tutordesk/db";
import type { WorkspaceRole } from "@tutordesk/shared";
import { forbidden, notFound } from "./errors";
import { requireSession } from "./session";

type MembershipRow = {
  membershipId: string;
  role: WorkspaceRole;
  workspaceId: string;
  workspaceName: string;
  workspaceSlug: string;
  workspaceTimezone: string;
  currency: string;
  invoicePrefix: string;
  paymentTermsDays: number;
  reminderHoursBefore: number;
  cancellationHours: number;
};

export type WorkspaceAccess = {
  session: Awaited<ReturnType<typeof requireSession>>;
  membership: MembershipRow;
};

export async function requireWorkspaceAccess(
  request: Request,
  allowedRoles: readonly WorkspaceRole[],
): Promise<WorkspaceAccess> {
  const session = await requireSession(request);

  const [membership] = await db
    .select({
      membershipId: memberships.id,
      role: memberships.role,
      workspaceId: workspaces.id,
      workspaceName: workspaces.name,
      workspaceSlug: workspaces.slug,
      workspaceTimezone: workspaces.timezone,
      currency: workspaces.currency,
      invoicePrefix: workspaces.invoicePrefix,
      paymentTermsDays: workspaces.paymentTermsDays,
      reminderHoursBefore: workspaces.reminderHoursBefore,
      cancellationHours: workspaces.cancellationHours,
    })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(and(eq(memberships.userId, session.user.id), eq(memberships.status, "active")))
    .limit(1);

  if (!membership) {
    throw notFound("Workspace not found.");
  }

  if (!allowedRoles.includes(membership.role)) {
    throw forbidden();
  }

  return { session, membership };
}

export async function findWorkspaceMember(
  workspaceId: string,
  userId: string,
  allowedRoles: readonly WorkspaceRole[],
) {
  const [member] = await db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(
      and(
        eq(memberships.workspaceId, workspaceId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
      ),
    )
    .limit(1);

  if (!member || !allowedRoles.includes(member.role)) {
    return null;
  }

  return member;
}
