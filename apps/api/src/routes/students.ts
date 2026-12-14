import { Router } from "express";
import { z } from "zod";
import {
  createStudentInputSchema,
  linkGuardianInputSchema,
  studentListQuerySchema,
  updateStudentInputSchema,
} from "@tutordesk/shared";
import { forbidden, notFound } from "../lib/errors";
import { findWorkspaceMember, requireWorkspaceAccess } from "../lib/workspace-access";
import { auditRequest } from "../lib/audit-request";
import {
  archiveStudent,
  createStudent,
  getStudent,
  linkGuardian,
  listGuardians,
  listStudents,
  unlinkGuardian,
  updateStudent,
  type StudentRow,
} from "../repositories/students";

export const studentsRouter = Router();

const studentIdSchema = z.string().uuid();
const userIdSchema = z.string().min(1);

function toStudentDto(row: StudentRow) {
  return {
    id: row.id,
    firstName: row.firstName,
    lastInitial: row.lastInitial,
    gradeBand: row.gradeBand,
    subjects: row.subjects,
    defaultRateCents: row.defaultRateCents,
    primaryTutorId: row.primaryTutorId,
    status: row.status,
    privateNotes: row.privateNotes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function assertTutorAssignment(
  workspaceId: string,
  actorUserId: string,
  actorRole: "owner" | "tutor" | "parent",
  primaryTutorId: string,
) {
  const tutor = await findWorkspaceMember(workspaceId, primaryTutorId, ["owner", "tutor"]);

  if (!tutor) {
    throw notFound("Tutor not found in this workspace.");
  }

  if (actorRole !== "owner" && actorUserId !== primaryTutorId) {
    throw forbidden("Only the owner can assign another tutor.");
  }
}

studentsRouter.get("/students", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const query = studentListQuerySchema.parse(request.query);
  const result = await listStudents(membership.workspaceId, query);

  response.json({
    students: result.data.map(toStudentDto),
    nextCursor: result.nextCursor,
  });
});

studentsRouter.post("/students", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const input = createStudentInputSchema.parse(request.body);
  const primaryTutorId = input.primaryTutorId ?? session.user.id;

  await assertTutorAssignment(
    membership.workspaceId,
    session.user.id,
    membership.role,
    primaryTutorId,
  );

  const student = await createStudent(membership.workspaceId, {
    ...input,
    primaryTutorId,
  });

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "student.created",
    entityType: "student",
    entityId: student.id,
  });

  response.status(201).json({ student: toStudentDto(student) });
});

studentsRouter.get("/students/:studentId", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const studentId = studentIdSchema.parse(request.params.studentId);

  const student = await getStudent(membership.workspaceId, studentId);

  if (!student) {
    throw notFound("Student not found.");
  }

  const guardians = await listGuardians(membership.workspaceId, studentId);

  response.json({
    student: toStudentDto(student),
    guardians,
  });
});

studentsRouter.patch("/students/:studentId", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const studentId = studentIdSchema.parse(request.params.studentId);
  const input = updateStudentInputSchema.parse(request.body);

  if (input.primaryTutorId) {
    await assertTutorAssignment(
      membership.workspaceId,
      session.user.id,
      membership.role,
      input.primaryTutorId,
    );
  }

  const student = await updateStudent(membership.workspaceId, studentId, input);

  if (!student) {
    throw notFound("Student not found.");
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "student.updated",
    entityType: "student",
    entityId: studentId,
  });

  response.json({ student: toStudentDto(student) });
});

studentsRouter.delete("/students/:studentId", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const studentId = studentIdSchema.parse(request.params.studentId);
  const student = await archiveStudent(membership.workspaceId, studentId);

  if (!student) {
    throw notFound("Student not found.");
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "student.archived",
    entityType: "student",
    entityId: studentId,
  });

  response.status(204).end();
});

studentsRouter.get("/students/:studentId/guardians", async (request, response) => {
  const { membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const studentId = studentIdSchema.parse(request.params.studentId);
  const student = await getStudent(membership.workspaceId, studentId);

  if (!student) {
    throw notFound("Student not found.");
  }

  response.json({ guardians: await listGuardians(membership.workspaceId, studentId) });
});

studentsRouter.post("/students/:studentId/guardians", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const studentId = studentIdSchema.parse(request.params.studentId);
  const input = linkGuardianInputSchema.parse(request.body);

  const student = await getStudent(membership.workspaceId, studentId);

  if (!student) {
    throw notFound("Student not found.");
  }

  const guardian = await findWorkspaceMember(membership.workspaceId, input.userId, ["parent"]);

  if (!guardian) {
    throw notFound("Parent account not found in this workspace.");
  }

  const link = await linkGuardian(membership.workspaceId, studentId, input);

  if (!link) {
    throw notFound("Student not found.");
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "guardian.linked",
    entityType: "student",
    entityId: studentId,
    metadata: { guardianUserId: guardian.userId },
  });

  response.status(201).json({
    guardian: {
      userId: guardian.userId,
      name: guardian.name,
      email: guardian.email,
      relationship: link.relationship,
      isPrimary: link.isPrimary,
      receivesInvoices: link.receivesInvoices,
    },
  });
});

studentsRouter.delete("/students/:studentId/guardians/:userId", async (request, response) => {
  const { session, membership } = await requireWorkspaceAccess(request, ["owner", "tutor"]);
  const studentId = studentIdSchema.parse(request.params.studentId);
  const userId = userIdSchema.parse(request.params.userId);
  const removed = await unlinkGuardian(membership.workspaceId, studentId, userId);

  if (!removed) {
    throw notFound("Guardian link not found.");
  }

  await auditRequest(request, {
    workspaceId: membership.workspaceId,
    actorUserId: session.user.id,
    action: "guardian.unlinked",
    entityType: "student",
    entityId: studentId,
    metadata: { guardianUserId: userId },
  });

  response.status(204).end();
});
