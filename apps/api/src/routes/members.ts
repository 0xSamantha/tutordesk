import { Router } from "express";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, memberships, user } from "@tutordesk/db";
import { requireWorkspaceAccess } from "../lib/workspace-access";

export const membersRouter = Router();

const membersQuerySchema = z.object({
  role: z.enum(["owner", "tutor", "parent", "all"]).default("all"),
});

membersRouter.get("/members", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const query = membersQuerySchema.parse(request.query);

  const conditions = [
    eq(memberships.workspaceId, membership.workspaceId),
    eq(memberships.status, "active"),
  ];

  if (query.role !== "all") {
    conditions.push(eq(memberships.role, query.role));
  }

  const rows = await db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(and(...conditions))
    .orderBy(memberships.role, user.name);

  response.json({ members: rows });
});
