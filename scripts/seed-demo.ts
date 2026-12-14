import "dotenv/config";
import { eq, inArray } from "drizzle-orm";
import {
  availabilityRules,
  db,
  lessons,
  memberships,
  sqlClient,
  studentGuardians,
  students,
  user,
  workspaces,
} from "@tutordesk/db";
import { auth } from "../apps/api/src/auth";
import { createInvoice, markInvoicePaidManual } from "../apps/api/src/repositories/invoices";
import { deleteWorkspaceAndMembers } from "../apps/api/src/repositories/privacy";

const ownerEmail = process.env.DEMO_OWNER_EMAIL ?? "demo-owner@tutordesk.local";
const ownerPassword = process.env.DEMO_OWNER_PASSWORD ?? "demo-owner-password-123";
const parentEmail = process.env.DEMO_PARENT_EMAIL ?? "demo-parent@tutordesk.local";
const parentPassword = process.env.DEMO_PARENT_PASSWORD ?? "demo-parent-password-123";
const workspaceSlug = process.env.DEMO_WORKSPACE_SLUG ?? "demo-tutoring";

const existingWorkspace = await db
  .select()
  .from(workspaces)
  .where(eq(workspaces.slug, workspaceSlug))
  .limit(1);

if (existingWorkspace[0]) {
  await deleteWorkspaceAndMembers(existingWorkspace[0].id);
}

const existingUsers = await db
  .select({ id: user.id })
  .from(user)
  .where(inArray(user.email, [ownerEmail, parentEmail]));

if (existingUsers.length > 0) {
  await db.delete(user).where(
    inArray(
      user.id,
      existingUsers.map((row) => row.id),
    ),
  );
}

const owner = await auth.api.signUpEmail({
  body: { email: ownerEmail, password: ownerPassword, name: "Sam Rivera" },
});
const parent = await auth.api.signUpEmail({
  body: { email: parentEmail, password: parentPassword, name: "Pat Morgan" },
});

const [workspace] = await db
  .insert(workspaces)
  .values({
    name: "Trader Sam Demo Tutoring",
    slug: workspaceSlug,
    timezone: "America/Los_Angeles",
    invoicePrefix: "DEMO",
    paymentTermsDays: 7,
  })
  .returning();

if (!workspace) throw new Error("Demo workspace creation failed.");

await db.insert(memberships).values([
  { workspaceId: workspace.id, userId: owner.user.id, role: "owner", status: "active" },
  { workspaceId: workspace.id, userId: parent.user.id, role: "parent", status: "active" },
]);

await db.insert(availabilityRules).values(
  [1, 2, 3, 4, 5].map((weekday) => ({
    workspaceId: workspace.id,
    tutorUserId: owner.user.id,
    weekday,
    startTime: "15:00",
    endTime: "19:00",
    timezone: "America/Los_Angeles",
  })),
);

const createdStudents = await db
  .insert(students)
  .values([
    {
      workspaceId: workspace.id,
      firstName: "Mia",
      lastInitial: "R",
      gradeBand: "6-8",
      subjects: ["Algebra 1", "Study skills"],
      defaultRateCents: 6500,
      primaryTutorId: owner.user.id,
      privateNotes: "Prefers worked examples and a quiet start.",
    },
    {
      workspaceId: workspace.id,
      firstName: "Ben",
      lastInitial: "T",
      gradeBand: "9-12",
      subjects: ["Geometry"],
      defaultRateCents: 7000,
      primaryTutorId: owner.user.id,
      privateNotes: "Confident with formulas; needs more word-problem practice.",
    },
    {
      workspaceId: workspace.id,
      firstName: "Ava",
      lastInitial: "L",
      gradeBand: "3-5",
      subjects: ["Reading", "Math"],
      defaultRateCents: 6000,
      primaryTutorId: owner.user.id,
      privateNotes: "Responds well to short, game-like review.",
    },
  ])
  .returning();

await db.insert(studentGuardians).values(
  createdStudents.map((student) => ({
    studentId: student.id,
    userId: parent.user.id,
    relationship: "Parent",
    isPrimary: true,
    receivesInvoices: true,
  })),
);

const day = 24 * 60 * 60 * 1000;
const base = new Date();
base.setUTCHours(23, 0, 0, 0);

function lessonDate(offsetDays: number, hourOffset = 0): Date {
  return new Date(base.getTime() + offsetDays * day + hourOffset * 60 * 60 * 1000);
}

const completedRows = [
  {
    student: createdStudents[0]!,
    startsAt: lessonDate(-21),
    privateNotes: "Private: still guessing at fraction equivalence.",
    sharedSummary: "Worked on equivalent fractions and two word problems.",
    homework: "Finish problems 1–6 in the workbook.",
  },
  {
    student: createdStudents[0]!,
    startsAt: lessonDate(-14),
    privateNotes: "Private: needs a slower check of negative signs.",
    sharedSummary: "Reviewed integer operations and corrected sign errors.",
    homework: "Practice the signed-number worksheet.",
  },
  {
    student: createdStudents[0]!,
    startsAt: lessonDate(-7),
    privateNotes: "Private: ready for a short quiz next time.",
    sharedSummary: "Mixed practice on fractions and integers.",
    homework: "Try the 10-question review sheet.",
  },
  {
    student: createdStudents[1]!,
    startsAt: lessonDate(-18),
    privateNotes: "Private: strong spatial reasoning.",
    sharedSummary: "Introduced triangle congruence and proof language.",
    homework: "Label the congruent parts on page 42.",
  },
  {
    student: createdStudents[1]!,
    startsAt: lessonDate(-11),
    privateNotes: "Private: needs more explicit proof structure.",
    sharedSummary: "Practiced two-column proofs with triangle congruence.",
    homework: "Complete proofs 1–3.",
  },
  {
    student: createdStudents[2]!,
    startsAt: lessonDate(-16),
    privateNotes: "Private: loses focus after 25 minutes.",
    sharedSummary: "Read a short passage and practiced retelling.",
    homework: "Read for 15 minutes and draw the beginning, middle, and end.",
  },
  {
    student: createdStudents[2]!,
    startsAt: lessonDate(-5),
    privateNotes: "Private: math confidence is improving.",
    sharedSummary: "Played a multiplication facts game and reviewed strategies.",
    homework: "Practice the 3s and 4s facts.",
  },
];

const completed = await db
  .insert(lessons)
  .values(
    completedRows.map((row) => ({
      workspaceId: workspace.id,
      studentId: row.student.id,
      tutorUserId: owner.user.id,
      startsAt: row.startsAt,
      endsAt: new Date(row.startsAt.getTime() + 60 * 60 * 1000),
      timezone: "America/Los_Angeles",
      mode: "in_person" as const,
      location: "North Park Library",
      status: "completed" as const,
      rateCents: row.student.defaultRateCents,
      billable: true,
      privateNotes: row.privateNotes,
      sharedSummary: row.sharedSummary,
      homework: row.homework,
    })),
  )
  .returning();

const upcoming = await db
  .insert(lessons)
  .values([
    ...[2, 5, 9].map((offset, index) => ({
      workspaceId: workspace.id,
      studentId: createdStudents[index % createdStudents.length]!.id,
      tutorUserId: owner.user.id,
      startsAt: lessonDate(offset),
      endsAt: new Date(lessonDate(offset).getTime() + 60 * 60 * 1000),
      timezone: "America/Los_Angeles",
      mode: index === 1 ? ("online" as const) : ("in_person" as const),
      location: index === 1 ? "https://meet.example.com/demo" : "North Park Library",
      status: "scheduled" as const,
      rateCents: createdStudents[index % createdStudents.length]!.defaultRateCents,
      billable: true,
    })),
    {
      workspaceId: workspace.id,
      studentId: createdStudents[0]!.id,
      tutorUserId: owner.user.id,
      startsAt: lessonDate(12),
      endsAt: new Date(lessonDate(12).getTime() + 60 * 60 * 1000),
      timezone: "America/Los_Angeles",
      mode: "online" as const,
      location: "https://meet.example.com/demo",
      status: "scheduled" as const,
      rateCents: createdStudents[0]!.defaultRateCents,
      billable: true,
    },
  ])
  .returning();

const paidInvoice = await createInvoice({
  workspaceId: workspace.id,
  parentUserId: parent.user.id,
  lessonIds: completed.slice(0, 3).map((lesson) => lesson.id),
});
await markInvoicePaidManual({
  workspaceId: workspace.id,
  invoiceId: paidInvoice.id,
  note: "Demo payment",
});

await createInvoice({
  workspaceId: workspace.id,
  parentUserId: parent.user.id,
  lessonIds: completed.slice(3, 5).map((lesson) => lesson.id),
});

console.log(
  JSON.stringify(
    {
      owner: { email: ownerEmail, password: ownerPassword },
      parent: { email: parentEmail, password: parentPassword },
      workspace: { id: workspace.id, slug: workspace.slug },
      students: createdStudents.length,
      completedLessons: completed.length,
      upcomingLessons: upcoming.length,
    },
    null,
    2,
  ),
);

await sqlClient.end();
