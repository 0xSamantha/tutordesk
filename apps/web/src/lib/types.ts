export type WorkspaceSummary = {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
};

export type MeResponse = {
  user: {
    id: string;
    name: string;
    email: string;
    timezone: string;
  };
  memberships: Array<{
    role: "owner" | "tutor" | "parent";
    workspace: WorkspaceSummary;
  }>;
};

export type Student = {
  id: string;
  firstName: string;
  lastInitial: string;
  gradeBand: string | null;
  subjects: string[];
  defaultRateCents: number;
  primaryTutorId: string;
  status: "active" | "archived";
  privateNotes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Guardian = {
  userId: string;
  name: string;
  email: string;
  relationship: string;
  isPrimary: boolean;
  receivesInvoices: boolean;
};

export type StudentListResponse = {
  students: Student[];
  nextCursor: string | null;
};

export type StudentDetailResponse = {
  student: Student;
  guardians: Guardian[];
};

export type Member = {
  userId: string;
  name: string;
  email: string;
  role: "owner" | "tutor" | "parent";
};

export type MembersResponse = {
  members: Member[];
};

export type SharedStudent = {
  id: string;
  firstName: string;
  lastInitial: string;
  gradeBand: string | null;
  subjects: string[];
  status: "active" | "archived";
  relationship: string;
  isPrimary: boolean;
};

export type PortalStudentsResponse = {
  students: SharedStudent[];
};

export type PortalStudentResponse = {
  student: SharedStudent;
};

export type AvailabilityRule = {
  id: string;
  weekday: number;
  startTime: string;
  endTime: string;
  timezone: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  createdAt: string;
};

export type AvailabilityException = {
  id: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  kind: "unavailable" | "available";
  reason: string | null;
  createdAt: string;
};

export type AvailabilityResponse = {
  timezone: string;
  rules: AvailabilityRule[];
  exceptions: AvailabilityException[];
};

export type LessonStatus = "scheduled" | "completed" | "canceled" | "no_show";
export type LessonMode = "in_person" | "online";

export type LessonListItem = {
  id: string;
  seriesId: string | null;
  studentId: string;
  studentFirstName: string;
  studentLastInitial: string;
  tutorUserId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  mode: LessonMode;
  location: string | null;
  status: LessonStatus;
  rateCents: number;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type LessonsResponse = {
  lessons: LessonListItem[];
};

export type Lesson = LessonListItem & {
  billable: boolean;
  privateNotes: string | null;
  sharedSummary: string | null;
  homework: string | null;
  cancelReason: string | null;
  canceledBy: string | null;
  invoiceId: string | null;
};

export type LessonDetailResponse = {
  lesson: Lesson;
  student: {
    id: string;
    firstName: string;
    lastInitial: string;
    gradeBand: string | null;
    subjects: string[];
    status: "active" | "archived";
  };
};

export type LessonSeries = {
  id: string;
  studentId: string;
  studentFirstName: string;
  studentLastInitial: string;
  tutorUserId: string;
  rrule: string;
  dtstart: string;
  timezone: string;
  durationMinutes: number;
  mode: LessonMode;
  location: string | null;
  rateCents: number;
  status: "active" | "ended";
  createdAt: string;
  summary: string;
};

export type LessonSeriesResponse = {
  series: LessonSeries[];
};

export type PortalLesson = {
  id: string;
  studentId: string;
  studentFirstName: string;
  studentLastInitial: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  status: LessonStatus;
  mode: LessonMode;
  location: string | null;
  sharedSummary: string | null;
  homework: string | null;
};

export type PortalLessonsResponse = {
  lessons: PortalLesson[];
};

export type InvoiceStatus = "draft" | "open" | "paid" | "void" | "overdue";

export type InvoiceListItem = {
  id: string;
  number: string;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  totalCents: number;
  amountPaidCents: number;
  parentUserId: string;
  parentName: string;
  parentEmail: string;
  createdAt: string;
};

export type InvoiceLineItem = {
  id: string;
  invoiceId: string;
  lessonId: string | null;
  description: string;
  quantity: number;
  unitAmountCents: number;
  amountCents: number;
  sortOrder: number;
};

export type Invoice = InvoiceListItem & {
  workspaceId: string;
  currency: string;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
  paidAt: string | null;
  voidedAt: string | null;
  notes: string | null;
  updatedAt: string;
};

export type InvoiceDetailResponse = {
  invoice: Invoice;
  parentName: string;
  parentEmail: string;
  items: InvoiceLineItem[];
};

export type EligibleLesson = {
  id: string;
  studentId: string;
  studentFirstName: string;
  studentLastInitial: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  status: LessonStatus;
  rateCents: number;
};

export type EligibleLessonsResponse = {
  lessons: EligibleLesson[];
};

export type PortalInvoice = {
  id: string;
  number: string;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  totalCents: number;
  amountPaidCents: number;
  paidAt: string | null;
  createdAt: string;
};

export type AuditEvent = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
};

export type AuditEventsResponse = {
  events: AuditEvent[];
  nextCursor: string | null;
};
