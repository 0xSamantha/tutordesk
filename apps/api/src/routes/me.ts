import { Router } from "express";
import { and, eq } from "drizzle-orm";
import { db, memberships, user, workspaces } from "@tutordesk/db";
import { requireSession } from "../lib/session";
import { forbidden, notFound } from "../lib/errors";

export const meRouter = Router();

meRouter.get("/me", async (request, response) => {
  const session = await requireSession(request);

  const [profile] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      timezone: user.timezone,
    })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);

  if (!profile) {
    throw notFound("User profile not found.");
  }

  const rows = await db
    .select({
      role: memberships.role,
      status: memberships.status,
      workspaceId: workspaces.id,
      workspaceName: workspaces.name,
      workspaceSlug: workspaces.slug,
      workspaceTimezone: workspaces.timezone,
      currency: workspaces.currency,
    })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(and(eq(memberships.userId, session.user.id), eq(memberships.status, "active")));

  response.json({
    user: profile,
    memberships: rows.map((row) => ({
      role: row.role,
      workspace: {
        id: row.workspaceId,
        name: row.workspaceName,
        slug: row.workspaceSlug,
        timezone: row.workspaceTimezone,
        currency: row.currency,
      },
    })),
  });
});

meRouter.get("/workspace", async (request, response) => {
  const session = await requireSession(request);

  const [row] = await db
    .select({
      role: memberships.role,
      workspaceId: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      timezone: workspaces.timezone,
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

  if (!row) {
    throw notFound("Workspace not found.");
  }

  if (row.role !== "owner" && row.role !== "tutor") {
    throw forbidden("Only tutors can access workspace settings.");
  }

  response.json({
    workspace: {
      id: row.workspaceId,
      name: row.name,
      slug: row.slug,
      timezone: row.timezone,
      currency: row.currency,
      invoicePrefix: row.invoicePrefix,
      paymentTermsDays: row.paymentTermsDays,
      reminderHoursBefore: row.reminderHoursBefore,
      cancellationHours: row.cancellationHours,
    },
    role: row.role,
  });
});
