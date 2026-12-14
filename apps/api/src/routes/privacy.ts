import { Router, type Request } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { deleteAccountInputSchema, deleteWorkspaceInputSchema } from "@tutordesk/shared";
import { auth } from "../auth";
import { AppError } from "../lib/errors";
import { auditRequest } from "../lib/audit-request";
import { requireWorkspaceAccess } from "../lib/workspace-access";
import { rateLimitByUser } from "../middleware/rate-limit";
import { anonymizeParentAccount, exportParentData, exportWorkspace } from "../repositories/export";
import { deleteWorkspaceAndMembers } from "../repositories/privacy";

export const privacyRouter = Router();

async function verifyPassword(request: Request, password: string) {
  try {
    const result = await auth.api.verifyPassword({
      body: { password },
      headers: fromNodeHeaders(request.headers),
    });

    if (!result.status) {
      throw new AppError(401, "INVALID_PASSWORD", "Password is incorrect.");
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    const statusCode = (error as { statusCode?: number }).statusCode;
    const status = (error as { status?: number | string }).status;
    if (
      statusCode === 400 ||
      statusCode === 401 ||
      status === 400 ||
      status === 401 ||
      status === "BAD_REQUEST" ||
      status === "UNAUTHORIZED"
    ) {
      throw new AppError(401, "INVALID_PASSWORD", "Password is incorrect.");
    }
    throw error;
  }
}

privacyRouter.get(
  "/workspace/export",
  rateLimitByUser({ name: "export", points: 5, windowSeconds: 3600 }),
  async (request, response) => {
    const { session, membership } = await requireWorkspaceAccess(request, ["owner"]);
    const data = await exportWorkspace(membership.workspaceId);

    if (!data) {
      throw new AppError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
    }

    await auditRequest(request, {
      workspaceId: membership.workspaceId,
      actorUserId: session.user.id,
      action: "workspace.exported",
      entityType: "workspace",
      entityId: membership.workspaceId,
    });

    response
      .type("application/json")
      .set(
        "Content-Disposition",
        `attachment; filename="tutordesk-workspace-${new Date().toISOString().slice(0, 10)}.json"`,
      )
      .send(JSON.stringify(data, null, 2));
  },
);

privacyRouter.post(
  "/workspace/delete",
  rateLimitByUser({ name: "delete-workspace", points: 3, windowSeconds: 3600 }),
  async (request, response) => {
    const { membership } = await requireWorkspaceAccess(request, ["owner"]);
    const input = deleteWorkspaceInputSchema.parse(request.body);

    if (input.confirmSlug !== membership.workspaceSlug) {
      throw new AppError(400, "CONFIRMATION_MISMATCH", "Workspace slug does not match.");
    }

    await verifyPassword(request, input.password);

    await deleteWorkspaceAndMembers(membership.workspaceId);
    response.status(204).end();
  },
);

privacyRouter.get(
  "/portal/export",
  rateLimitByUser({ name: "export", points: 5, windowSeconds: 3600 }),
  async (request, response) => {
    const { session, membership } = await requireWorkspaceAccess(request, ["parent"]);
    const data = await exportParentData({
      workspaceId: membership.workspaceId,
      userId: session.user.id,
    });

    await auditRequest(request, {
      workspaceId: membership.workspaceId,
      actorUserId: session.user.id,
      action: "portal.exported",
      entityType: "parent_account",
      entityId: session.user.id,
    });

    response
      .type("application/json")
      .set(
        "Content-Disposition",
        `attachment; filename="tutordesk-parent-data-${new Date().toISOString().slice(0, 10)}.json"`,
      )
      .send(JSON.stringify(data, null, 2));
  },
);

privacyRouter.post(
  "/portal/delete-account",
  rateLimitByUser({ name: "delete-account", points: 3, windowSeconds: 3600 }),
  async (request, response) => {
    const { session, membership } = await requireWorkspaceAccess(request, ["parent"]);
    const input = deleteAccountInputSchema.parse(request.body);
    await verifyPassword(request, input.password);

    await auditRequest(request, {
      workspaceId: membership.workspaceId,
      actorUserId: session.user.id,
      action: "portal.account_deleted",
      entityType: "parent_account",
      entityId: session.user.id,
    });

    await anonymizeParentAccount({
      workspaceId: membership.workspaceId,
      userId: session.user.id,
    });

    response.status(204).end();
  },
);
