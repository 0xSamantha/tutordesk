import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, user } from "@tutordesk/db";
import {
  acceptInviteInputSchema,
  createInviteInputSchema,
  formatInTimeZone,
} from "@tutordesk/shared";
import { env } from "../env";
import { auth } from "../auth";
import { AppError, notFound } from "../lib/errors";
import { sendInviteEmail } from "../lib/email";
import { auditRequest } from "../lib/audit-request";
import { rateLimitByIp } from "../middleware/rate-limit";
import { requireWorkspaceAccess } from "../lib/workspace-access";
import {
  acceptInvite,
  createInvite,
  deleteInvite,
  findInviteByTokenHash,
  findMemberByEmail,
  findPendingInviteByEmail,
  generateInviteToken,
  hashInviteToken,
  listInvites,
  type InviteRow,
} from "../repositories/invites";

export const invitesRouter = Router();

const inviteTokenSchema = z.string().min(20).max(200);

function inviteStatus(invite: Pick<InviteRow, "acceptedAt" | "expiresAt">) {
  if (invite.acceptedAt) return "accepted";
  if (invite.expiresAt <= new Date()) return "expired";
  return "pending";
}

function toInviteDto(invite: InviteRow) {
  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    status: inviteStatus(invite),
    expiresAt: invite.expiresAt,
    acceptedAt: invite.acceptedAt,
    createdAt: invite.createdAt,
  };
}

invitesRouter.get("/invites", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner"]);
  const rows = await listInvites(membership.workspaceId);

  response.json({
    invites: rows.map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role,
      status: inviteStatus(row),
      expiresAt: row.expiresAt,
      acceptedAt: row.acceptedAt,
      createdAt: row.createdAt,
      inviterName: row.inviterName,
    })),
  });
});

invitesRouter.post("/invites", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner"]);
  const input = createInviteInputSchema.parse(request.body);

  const existingMember = await findMemberByEmail(membership.workspaceId, input.email);
  if (existingMember) {
    throw new AppError(409, "ALREADY_MEMBER", "That email already belongs to this workspace.");
  }

  const pending = await findPendingInviteByEmail(membership.workspaceId, input.email);
  if (pending) {
    throw new AppError(409, "INVITE_EXISTS", "That email already has a pending invitation.");
  }

  const token = generateInviteToken();
  const expiresAt = new Date(Date.now() + env.INVITE_EXPIRES_DAYS * 24 * 60 * 60 * 1000);
  const invite = await createInvite({
    workspaceId: membership.workspaceId,
    email: input.email,
    tokenHash: hashInviteToken(token),
    expiresAt,
    invitedBy: session.user.id,
  });

  const inviteUrl = new URL(`/accept-invite/${token}`, env.APP_BASE_URL).toString();

  try {
    await sendInviteEmail({
      to: input.email,
      workspaceName: membership.workspaceName,
      inviterName: session.user.name,
      inviteUrl,
      expiresAt: formatInTimeZone(expiresAt, membership.workspaceTimezone, {
        dateStyle: "long",
        timeStyle: undefined,
      }),
    });
  } catch (error) {
    await deleteInvite(invite.id);
    throw error;
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "invite.created",
    entityType: "invite",
    entityId: invite.id,
    metadata: { role: invite.role, expiresAt: invite.expiresAt.toISOString() },
  });

  response.status(201).json({ invite: toInviteDto(invite) });
});

invitesRouter.get("/invites/:token", async (request, response) => {
  const token = inviteTokenSchema.parse(request.params.token);
  const row = await findInviteByTokenHash(hashInviteToken(token));

  if (!row) {
    throw notFound("Invitation not found.");
  }

  const status = inviteStatus(row.invite);

  if (status === "accepted") {
    throw new AppError(410, "INVITE_USED", "This invitation has already been used.");
  }

  if (status === "expired") {
    throw new AppError(410, "INVITE_EXPIRED", "This invitation has expired.");
  }

  response.json({
    invite: {
      email: row.invite.email,
      role: row.invite.role,
      workspaceName: row.workspaceName,
      expiresAt: row.invite.expiresAt,
    },
  });
});

invitesRouter.post(
  "/invites/:token/accept",
  rateLimitByIp({ name: "invite-accept", points: 20, windowSeconds: 60 }),
  async (request, response) => {
    const token = inviteTokenSchema.parse(request.params.token);
    const input = acceptInviteInputSchema.parse(request.body);
    const row = await findInviteByTokenHash(hashInviteToken(token));

    if (!row) {
      throw notFound("Invitation not found.");
    }

    const status = inviteStatus(row.invite);

    if (status === "accepted") {
      throw new AppError(410, "INVITE_USED", "This invitation has already been used.");
    }

    if (status === "expired") {
      throw new AppError(410, "INVITE_EXPIRED", "This invitation has expired.");
    }

    const [existingUser] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, row.invite.email))
      .limit(1);

    if (existingUser) {
      throw new AppError(409, "ACCOUNT_EXISTS", "An account already exists for this email.");
    }

    let createdUserId: string | undefined;

    try {
      const signUp = await auth.api.signUpEmail({
        body: {
          email: row.invite.email,
          password: input.password,
          name: input.name,
        },
      });

      createdUserId = signUp.user.id;

      const accepted = await acceptInvite(row.invite.id, createdUserId);

      if (accepted.kind !== "accepted") {
        throw new AppError(
          410,
          accepted.kind === "expired" ? "INVITE_EXPIRED" : "INVITE_USED",
          accepted.kind === "expired"
            ? "This invitation has expired."
            : "This invitation has already been used.",
        );
      }

      await auditRequest(request, {
        workspaceId: row.invite.workspaceId,
        actorUserId: createdUserId,
        action: "invite.accepted",
        entityType: "invite",
        entityId: row.invite.id,
        metadata: { role: accepted.invite.role },
      });

      response.status(201).json({
        account: {
          email: row.invite.email,
          workspaceId: row.invite.workspaceId,
          role: accepted.invite.role,
        },
      });
    } catch (error) {
      if (createdUserId) {
        await db.delete(user).where(eq(user.id, createdUserId));
      }
      throw error;
    }
  },
);
