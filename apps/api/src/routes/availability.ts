import { Router } from "express";
import { z } from "zod";
import {
  createAvailabilityExceptionInputSchema,
  createAvailabilityRuleInputSchema,
  updateAvailabilityRuleInputSchema,
} from "@tutordesk/shared";
import { AppError, notFound } from "../lib/errors";
import { requireWorkspaceAccess } from "../lib/workspace-access";
import { auditRequest } from "../lib/audit-request";
import {
  createAvailabilityException,
  createAvailabilityRule,
  deleteAvailabilityException,
  deleteAvailabilityRule,
  findOverlappingRule,
  getAvailabilityRule,
  listAvailability,
  updateAvailabilityRule,
} from "../repositories/availability";

export const availabilityRouter = Router();

const idSchema = z.string().uuid();

availabilityRouter.get("/availability", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const data = await listAvailability(membership.workspaceId, session.user.id);

  response.json({
    timezone: membership.workspaceTimezone,
    rules: data.rules,
    exceptions: data.exceptions,
  });
});

availabilityRouter.post("/availability", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const input = createAvailabilityRuleInputSchema.parse(request.body);
  const rule = {
    weekday: input.weekday,
    startTime: input.startTime,
    endTime: input.endTime,
    timezone: input.timezone ?? membership.workspaceTimezone,
    effectiveFrom: input.effectiveFrom ?? null,
    effectiveTo: input.effectiveTo ?? null,
  };

  const overlap = await findOverlappingRule({
    workspaceId: membership.workspaceId,
    tutorUserId: session.user.id,
    ...rule,
  });

  if (overlap) {
    throw new AppError(
      409,
      "AVAILABILITY_OVERLAP",
      "That time overlaps an existing availability rule.",
    );
  }

  const created = await createAvailabilityRule({
    workspaceId: membership.workspaceId,
    tutorUserId: session.user.id,
    ...rule,
  });

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "availability_rule.created",
    entityType: "availability_rule",
    entityId: created.id,
    metadata: { weekday: created.weekday },
  });

  response.status(201).json({ rule: created });
});

availabilityRouter.patch("/availability/:ruleId", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const ruleId = idSchema.parse(request.params.ruleId);
  const existing = await getAvailabilityRule(membership.workspaceId, session.user.id, ruleId);

  if (!existing) {
    throw notFound("Availability rule not found.");
  }

  const input = updateAvailabilityRuleInputSchema.parse(request.body);
  const merged = createAvailabilityRuleInputSchema.parse({
    weekday: input.weekday ?? existing.weekday,
    startTime: input.startTime ?? existing.startTime,
    endTime: input.endTime ?? existing.endTime,
    timezone: input.timezone ?? existing.timezone,
    effectiveFrom: input.effectiveFrom === undefined ? existing.effectiveFrom : input.effectiveFrom,
    effectiveTo: input.effectiveTo === undefined ? existing.effectiveTo : input.effectiveTo,
  });

  const normalized = {
    weekday: merged.weekday,
    startTime: merged.startTime,
    endTime: merged.endTime,
    timezone: merged.timezone ?? existing.timezone,
    effectiveFrom: merged.effectiveFrom ?? null,
    effectiveTo: merged.effectiveTo ?? null,
  };

  const overlap = await findOverlappingRule({
    workspaceId: membership.workspaceId,
    tutorUserId: session.user.id,
    excludeRuleId: ruleId,
    ...normalized,
  });

  if (overlap) {
    throw new AppError(
      409,
      "AVAILABILITY_OVERLAP",
      "That time overlaps an existing availability rule.",
    );
  }

  const rule = await updateAvailabilityRule(
    membership.workspaceId,
    session.user.id,
    ruleId,
    normalized,
  );

  if (!rule) {
    throw notFound("Availability rule not found.");
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "availability_rule.updated",
    entityType: "availability_rule",
    entityId: ruleId,
  });

  response.json({ rule });
});

availabilityRouter.delete("/availability/:ruleId", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const ruleId = idSchema.parse(request.params.ruleId);
  const deleted = await deleteAvailabilityRule(membership.workspaceId, session.user.id, ruleId);

  if (!deleted) {
    throw notFound("Availability rule not found.");
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "availability_rule.deleted",
    entityType: "availability_rule",
    entityId: ruleId,
  });

  response.status(204).end();
});

availabilityRouter.post("/availability/exceptions", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const input = createAvailabilityExceptionInputSchema.parse(request.body);

  const exception = await createAvailabilityException({
    workspaceId: membership.workspaceId,
    tutorUserId: session.user.id,
    date: input.date,
    startTime: input.startTime ?? null,
    endTime: input.endTime ?? null,
    kind: input.kind,
    reason: input.reason ?? null,
  });

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "availability_exception.created",
    entityType: "availability_exception",
    entityId: exception.id,
    metadata: { kind: exception.kind, date: exception.date },
  });

  response.status(201).json({ exception });
});

availabilityRouter.delete("/availability/exceptions/:exceptionId", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const exceptionId = idSchema.parse(request.params.exceptionId);
  const deleted = await deleteAvailabilityException(
    membership.workspaceId,
    session.user.id,
    exceptionId,
  );

  if (!deleted) {
    throw notFound("Availability exception not found.");
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "availability_exception.deleted",
    entityType: "availability_exception",
    entityId: exceptionId,
  });

  response.status(204).end();
});
