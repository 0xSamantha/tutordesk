import { Router } from "express";
import { z } from "zod";
import { env } from "../env";
import { requireWorkspaceAccess } from "../lib/workspace-access";
import { auditRequest } from "../lib/audit-request";
import { rateLimitByIp } from "../middleware/rate-limit";
import {
  createCalendarToken,
  findCalendarToken,
  generateCalendarToken,
  hashCalendarToken,
  listParentFeedLessons,
  listTutorFeedLessons,
  revokeCalendarTokens,
  touchCalendarToken,
  type CalendarScope,
} from "../repositories/calendar";
import { buildIcs, type IcsEvent } from "../services/ics";

export const calendarRouter = Router();

const tokenQuerySchema = z.object({
  token: z.string().min(20).max(200),
});

function feedUrl(token: string): string {
  const url = new URL("/calendar.ics", env.BETTER_AUTH_URL);
  url.searchParams.set("token", token);
  return url.toString();
}

calendarRouter.post("/api/v1/calendar/token", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, [
    "owner",
    "tutor",
    "parent",
  ]);
  const scope: CalendarScope = membership.role === "parent" ? "parent" : "tutor";
  const token = generateCalendarToken();

  const calendarToken = await createCalendarToken({
    workspaceId: membership.workspaceId,
    userId: session.user.id,
    scope,
    tokenHash: hashCalendarToken(token),
  });

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "calendar_token.created",
    entityType: "calendar_token",
    entityId: calendarToken.id,
    metadata: { scope },
  });

  response.status(201).json({
    scope,
    url: feedUrl(token),
  });
});

calendarRouter.delete("/api/v1/calendar/token", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, [
    "owner",
    "tutor",
    "parent",
  ]);

  await revokeCalendarTokens(membership.workspaceId, session.user.id);
  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "calendar_token.revoked",
    entityType: "calendar_token",
    entityId: session.user.id,
  });
  response.status(204).end();
});

calendarRouter.get(
  "/calendar.ics",
  rateLimitByIp({ name: "calendar-feed", points: 60, windowSeconds: 60 }),
  async (request, response) => {
    const parsed = tokenQuerySchema.safeParse(request.query);

    if (!parsed.success) {
      response.status(404).type("text/plain").send("Calendar feed not found.");
      return;
    }

    const token = await findCalendarToken(hashCalendarToken(parsed.data.token));

    if (!token || token.revokedAt) {
      response.status(404).type("text/plain").send("Calendar feed not found.");
      return;
    }

    const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const to = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);

    const rows =
      token.scope === "parent"
        ? await listParentFeedLessons({
            workspaceId: token.workspaceId,
            parentUserId: token.userId,
            from,
            to,
          })
        : await listTutorFeedLessons({
            workspaceId: token.workspaceId,
            tutorUserId: token.userId,
            from,
            to,
          });

    const events: IcsEvent[] = rows.map((lesson) => ({
      uid: `${lesson.id}@tutordesk`,
      startsAt: lesson.startsAt,
      endsAt: lesson.endsAt,
      summary: `Tutoring — ${lesson.firstName} ${lesson.lastInitial}.`,
      description: `${lesson.mode === "online" ? "Online" : "In person"}${
        lesson.location ? ` · ${lesson.location}` : ""
      }`,
      location: lesson.location,
    }));

    await touchCalendarToken(token.id);

    response
      .status(200)
      .type("text/calendar; charset=utf-8")
      .set("Content-Disposition", 'inline; filename="tutordesk.ics"')
      .set("Cache-Control", "no-store")
      .send(buildIcs(events));
  },
);
