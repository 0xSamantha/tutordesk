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

export const createInviteInputSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const acceptInviteInputSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name.").max(120),
    password: z.string().min(10, "Use at least 10 characters.").max(200),
  })
  .strict();

const timeOfDaySchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, "Use HH:MM.");

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");

export const weekdaySchema = z.number().int().min(0).max(6);

export const createAvailabilityRuleInputSchema = z
  .object({
    weekday: weekdaySchema,
    startTime: timeOfDaySchema,
    endTime: timeOfDaySchema,
    timezone: timeZoneSchema.optional(),
    effectiveFrom: dateOnlySchema.nullable().optional(),
    effectiveTo: dateOnlySchema.nullable().optional(),
  })
  .strict()
  .refine((value) => value.endTime > value.startTime, {
    path: ["endTime"],
    message: "End time must be after start time.",
  })
  .refine(
    (value) =>
      !value.effectiveFrom || !value.effectiveTo || value.effectiveFrom <= value.effectiveTo,
    {
      path: ["effectiveTo"],
      message: "End date must be on or after the start date.",
    },
  );

export const updateAvailabilityRuleInputSchema = z
  .object({
    weekday: weekdaySchema.optional(),
    startTime: timeOfDaySchema.optional(),
    endTime: timeOfDaySchema.optional(),
    timezone: timeZoneSchema.optional(),
    effectiveFrom: dateOnlySchema.nullable().optional(),
    effectiveTo: dateOnlySchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");

export const createAvailabilityExceptionInputSchema = z
  .object({
    date: dateOnlySchema,
    startTime: timeOfDaySchema.nullable().optional(),
    endTime: timeOfDaySchema.nullable().optional(),
    kind: z.enum(["unavailable", "available"]),
    reason: z.string().trim().max(200).nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      (value.startTime == null && value.endTime == null) ||
      (value.startTime != null && value.endTime != null),
    {
      path: ["endTime"],
      message: "Provide both start and end times, or neither for a full day.",
    },
  )
  .refine(
    (value) => value.startTime == null || value.endTime == null || value.endTime > value.startTime,
    {
      path: ["endTime"],
      message: "End time must be after start time.",
    },
  );

export const lessonModeSchema = z.enum(["in_person", "online"]);
export type LessonMode = z.infer<typeof lessonModeSchema>;

export const lessonStatusSchema = z.enum(["scheduled", "completed", "canceled", "no_show"]);
export type LessonStatus = z.infer<typeof lessonStatusSchema>;

export const createLessonInputSchema = z
  .object({
    studentId: uuidSchema,
    startsAt: z.string().datetime(),
    durationMinutes: z.number().int().min(15).max(240),
    mode: lessonModeSchema,
    location: z.string().trim().max(300).nullable().optional(),
    rateCents: moneyCentsSchema.optional(),
    force: z.boolean().default(false),
  })
  .strict();

export const updateLessonInputSchema = z
  .object({
    version: z.number().int().positive(),
    startsAt: z.string().datetime().optional(),
    durationMinutes: z.number().int().min(15).max(240).optional(),
    mode: lessonModeSchema.optional(),
    location: z.string().trim().max(300).nullable().optional(),
    rateCents: moneyCentsSchema.optional(),
    force: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) => Object.keys(value).some((key) => key !== "version" && key !== "force"),
    "Provide at least one field to update.",
  );

export const cancelLessonInputSchema = z
  .object({
    version: z.number().int().positive(),
    reason: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const lessonListQuerySchema = z
  .object({
    from: z.string().datetime(),
    to: z.string().datetime(),
    studentId: uuidSchema.optional(),
    status: z.enum(["all", "scheduled", "completed", "canceled", "no_show"]).default("all"),
  })
  .refine((value) => new Date(value.to) > new Date(value.from), {
    path: ["to"],
    message: "The range end must be after the start.",
  })
  .refine(
    (value) =>
      new Date(value.to).getTime() - new Date(value.from).getTime() <= 62 * 24 * 60 * 60 * 1000,
    {
      path: ["to"],
      message: "Choose a range of 62 days or less.",
    },
  );

export const recurrenceInputSchema = z
  .object({
    frequency: z.enum(["daily", "weekly"]),
    interval: z.number().int().min(1).max(8).default(1),
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    until: dateOnlySchema.nullable().optional(),
    count: z.number().int().min(1).max(104).optional(),
  })
  .strict()
  .refine((value) => !(value.until && value.count), {
    path: ["count"],
    message: "Choose an end date or an occurrence count, not both.",
  })
  .refine((value) => value.frequency === "weekly" || !value.weekdays, {
    path: ["weekdays"],
    message: "Weekdays only apply to weekly recurrence.",
  });

export const createLessonSeriesInputSchema = z
  .object({
    studentId: uuidSchema,
    startsAt: z.string().datetime(),
    durationMinutes: z.number().int().min(15).max(240),
    mode: lessonModeSchema,
    location: z.string().trim().max(300).nullable().optional(),
    rateCents: moneyCentsSchema.optional(),
    force: z.boolean().default(false),
    recurrence: recurrenceInputSchema,
  })
  .strict();

export const completeLessonInputSchema = z
  .object({
    version: z.number().int().positive(),
    privateNotes: z.string().trim().max(5000).nullable().optional(),
    sharedSummary: z.string().trim().max(5000).nullable().optional(),
    homework: z.string().trim().max(5000).nullable().optional(),
    billable: z.boolean().optional(),
  })
  .strict();

export const noShowLessonInputSchema = z
  .object({
    version: z.number().int().positive(),
    billable: z.boolean().default(true),
    privateNotes: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

export const updateLessonNotesInputSchema = z
  .object({
    version: z.number().int().positive(),
    privateNotes: z.string().trim().max(5000).nullable().optional(),
    sharedSummary: z.string().trim().max(5000).nullable().optional(),
    homework: z.string().trim().max(5000).nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      Object.keys(value).some(
        (key) =>
          key !== "version" &&
          key !== "privateNotes" &&
          key !== "sharedSummary" &&
          key !== "homework",
      ) ||
      value.privateNotes !== undefined ||
      value.sharedSummary !== undefined ||
      value.homework !== undefined,
    "Provide at least one note field.",
  );

export const createInvoiceInputSchema = z
  .object({
    parentUserId: z.string().min(1),
    lessonIds: z.array(uuidSchema).min(1).max(100),
  })
  .strict();

export const markInvoicePaidInputSchema = z
  .object({
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const deleteAccountInputSchema = z
  .object({
    confirm: z.literal("DELETE"),
    password: z.string().min(1),
  })
  .strict();

export const deleteWorkspaceInputSchema = z
  .object({
    confirmSlug: z.string().trim().min(1),
    password: z.string().min(1),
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
