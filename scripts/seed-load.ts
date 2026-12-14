import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, lessons, memberships, sqlClient, students, user, workspaces } from "@tutordesk/db";
import { auth } from "../apps/api/src/auth";

const email = process.env.LOAD_OWNER_EMAIL ?? "load@tutordesk.local";
const password = process.env.LOAD_OWNER_PASSWORD ?? "load-password-123";
const slug = process.env.LOAD_WORKSPACE_SLUG ?? `load-workspace-${Date.now()}`;
const lessonCount = Number(process.env.LOAD_LESSON_COUNT ?? 10000);

const existing = await db.select().from(user).where(eq(user.email, email)).limit(1);
let ownerId = existing[0]?.id;

if (!ownerId) {
  const signUp = await auth.api.signUpEmail({
    body: { email, password, name: "Load Test Owner" },
  });
  ownerId = signUp.user.id;
}

const [workspace] = await db
  .insert(workspaces)
  .values({ name: "Load Test Workspace", slug })
  .returning();

if (!workspace) {
  throw new Error("Workspace creation failed.");
}

await db.insert(memberships).values({
  workspaceId: workspace.id,
  userId: ownerId,
  role: "owner",
  status: "active",
});

const [student] = await db
  .insert(students)
  .values({
    workspaceId: workspace.id,
    firstName: "Load",
    lastInitial: "T",
    gradeBand: "6-8",
    subjects: ["Math"],
    defaultRateCents: 6500,
    primaryTutorId: ownerId,
  })
  .returning();

if (!student) throw new Error("Student creation failed.");

const base = Date.UTC(2026, 0, 1, 18, 0, 0);
const batchSize = 500;

for (let start = 0; start < lessonCount; start += batchSize) {
  const end = Math.min(start + batchSize, lessonCount);
  const rows = Array.from({ length: end - start }, (_, index) => {
    const offset = start + index;
    const startsAt = new Date(base + offset * 6 * 60 * 60 * 1000);
    return {
      workspaceId: workspace.id,
      studentId: student.id,
      tutorUserId: ownerId!,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 60 * 60 * 1000),
      timezone: "America/Los_Angeles",
      mode: "in_person" as const,
      location: "Load test room",
      status: "scheduled" as const,
      rateCents: 6500,
    };
  });

  await db.insert(lessons).values(rows);
}

console.log(
  JSON.stringify(
    { email, password, workspaceSlug: slug, workspaceId: workspace.id, lessons: lessonCount },
    null,
    2,
  ),
);

await sqlClient.end();
