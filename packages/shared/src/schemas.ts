import { z } from "zod";
import { isValidIanaTimeZone } from "./time";

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const timeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .refine(isValidIanaTimeZone, "Use a valid IANA time zone.");

export const moneyCentsSchema = z.number().int().nonnegative().max(10_000_000);

export const uuidSchema = z.string().uuid();

export const workspaceRoleSchema = z.enum(["owner", "tutor", "parent"]);
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;

export const studentStatusSchema = z.enum(["active", "archived"]);
export type StudentStatus = z.infer<typeof studentStatusSchema>;

const studentFields = {
  firstName: z.string().trim().min(1, "Enter a first name.").max(80),
  lastInitial: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{1,2}$/, "Use one or two letters.")
    .transform((value) => value.toUpperCase()),
  gradeBand: z.string().trim().max(30).nullable().optional(),
  subjects: z.array(z.string().trim().min(1).max(60)).max(20),
  defaultRateCents: moneyCentsSchema,
  primaryTutorId: z.string().min(1).optional(),
  privateNotes: z.string().trim().max(5000).nullable().optional(),
};

export const createStudentInputSchema = z
  .object({
    ...studentFields,
    subjects: studentFields.subjects.default([]),
    defaultRateCents: studentFields.defaultRateCents.default(0),
  })
  .strict();

export const updateStudentInputSchema = z
  .object(studentFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

export const studentListQuerySchema = z.object({
  status: z.enum(["active", "archived", "all"]).default("active"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).optional(),
});

export const linkGuardianInputSchema = z
  .object({
    userId: z.string().min(1),
    relationship: z.string().trim().min(1).max(50),
    isPrimary: z.boolean().default(false),
    receivesInvoices: z.boolean().default(true),
  })
  .strict();

export const createOwnerInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(10).max(200),
  name: z.string().trim().min(1).max(120),
  workspaceName: z.string().trim().min(1).max(120),
  workspaceSlug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and hyphens."),
  timeZone: timeZoneSchema.default("America/Los_Angeles"),
});
