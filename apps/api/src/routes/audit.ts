import { Router } from "express";
import { z } from "zod";
import { requireWorkspaceAccess } from "../lib/workspace-access";
import { listAuditEvents } from "../repositories/audit";

export const auditRouter = Router();

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).optional(),
  action: z.string().trim().max(120).optional(),
  entityType: z.string().trim().max(60).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

auditRouter.get("/audit-events", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner"]);
  const query = querySchema.parse(request.query);
  const result = await listAuditEvents(membership.workspaceId, query);

  response.json({
    events: result.data,
    nextCursor: result.nextCursor,
  });
});
