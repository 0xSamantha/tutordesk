import type { Request } from "express";
import { recordAuditEvent } from "../repositories/audit";

export async function auditRequest(
  request: Request,
  input: {
    workspaceId: string;
    actorUserId: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, unknown>;
  },
) {
  await recordAuditEvent({
    ...input,
    ip: request.ip ?? null,
    userAgent: request.headers["user-agent"] ?? null,
  });
}
