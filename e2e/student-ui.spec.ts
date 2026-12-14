import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { eq, inArray } from "drizzle-orm";
import {
  db,
  lessons,
  memberships,
  sqlClient,
  students,
  studentGuardians,
  user,
  workspaces,
} from "@tutordesk/db";
import { auth } from "../apps/api/src/auth";

const suffix = randomUUID().slice(0, 8);
const password = "e2e-password-123";
const ownerEmail = `e2e-owner-${suffix}@example.com`;
const parentEmail = `e2e-parent-${suffix}@example.com`;
const parentName = "E2E Parent";

async function scanA11y(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((violation) =>
    ["serious", "critical"].includes(violation.impact ?? ""),
  );
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}

let workspaceId = "";

test.describe("student management UI", () => {
  test.beforeAll(async () => {
    const owner = await auth.api.signUpEmail({
      body: { email: ownerEmail, password, name: "E2E Owner" },
    });
    const parent = await auth.api.signUpEmail({
      body: { email: parentEmail, password, name: parentName },
    });

    const [workspace] = await db
      .insert(workspaces)
      .values({ name: "E2E Tutoring", slug: `e2e-tutoring-${suffix}` })
      .returning();

    if (!workspace) {
      throw new Error("E2E workspace setup failed.");
    }

    workspaceId = workspace.id;

    await db.insert(memberships).values([
      { workspaceId, userId: owner.user.id, role: "owner", status: "active" },
      { workspaceId, userId: parent.user.id, role: "parent", status: "active" },
    ]);

    const [invoiceStudent] = await db
      .insert(students)
      .values({
        workspaceId,
        firstName: "Invoice",
        lastInitial: "I",
        gradeBand: "6-8",
        subjects: ["Math"],
        defaultRateCents: 6500,
        primaryTutorId: owner.user.id,
      })
      .returning();

    if (!invoiceStudent) {
      throw new Error("Invoice e2e student setup failed.");
    }

    await db.insert(studentGuardians).values({
      studentId: invoiceStudent.id,
      userId: parent.user.id,
      relationship: "Parent",
      isPrimary: true,
      receivesInvoices: true,
    });

    await db.insert(lessons).values({
      workspaceId,
      studentId: invoiceStudent.id,
      tutorUserId: owner.user.id,
      startsAt: new Date("2026-12-12T18:00:00.000Z"),
      endsAt: new Date("2026-12-12T19:00:00.000Z"),
      timezone: "America/Los_Angeles",
      mode: "in_person",
      location: "Library",
      status: "completed",
      rateCents: 6500,
      billable: true,
      sharedSummary: "Invoice e2e completed lesson.",
    });
  });

  test.afterAll(async () => {
    if (workspaceId) {
      await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
    }
    await db.delete(user).where(inArray(user.email, [ownerEmail, parentEmail]));
    await sqlClient.end();
  });

  test("creates, edits, links, and archives a student", async ({ page, browser }) => {
    await page.goto("/login");
    await page.fill("#email", ownerEmail);
    await page.fill("#password", password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("http://localhost:5173/");

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "E2E Tutoring" })).toBeVisible();
    await scanA11y(page);

    await page.goto("/students");
    await expect(page.getByRole("heading", { name: "Students" })).toBeVisible();
    await scanA11y(page);
    await page.getByRole("link", { name: "Add student" }).first().click();
    await page.waitForURL("**/students/new");

    await page.fill("#firstName", "E2E");
    await page.fill("#lastInitial", "Z");
    await page.fill("#gradeBand", "6-8");
    await page.fill("#rateDollars", "72.00");
    await page.fill("#subjects", "Geometry, Study skills");
    await page.fill("#privateNotes", "E2E private note.");
    await page.getByRole("button", { name: "Create student" }).click();

    await page.waitForURL(/\/students\/[0-9a-f-]+$/);
    await expect(page.getByRole("heading", { name: "E2E Z." })).toBeVisible();

    await page.fill("#gradeBand", "9-12");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Student details saved.")).toBeVisible();

    await page.selectOption("#guardianUserId", {
      label: `${parentName} · ${parentEmail}`,
    });
    await page.getByRole("button", { name: "Link guardian" }).click();
    await expect(page.getByText(parentName)).toBeVisible();
    await expect(page.getByText(parentEmail)).toBeVisible();
    const studentUrl = page.url();

    const parentContext = await browser.newContext();
    const parentPage = await parentContext.newPage();
    await parentPage.goto("/login");
    await parentPage.fill("#email", parentEmail);
    await parentPage.fill("#password", password);
    await parentPage.getByRole("button", { name: "Sign in" }).click();
    await parentPage.waitForURL("**/portal");
    await expect(parentPage.getByRole("heading", { name: "Welcome, E2E." })).toBeVisible();
    await expect(parentPage.getByText("E2E Z.")).toBeVisible();
    await scanA11y(parentPage);

    await parentPage.locator("a.portal-student-card").filter({ hasText: "E2E Z." }).click();
    await parentPage.waitForURL(/\/portal\/students\/[0-9a-f-]+$/);
    await expect(parentPage.getByRole("heading", { name: "E2E Z." })).toBeVisible();
    await expect(parentPage.getByText("E2E private note.")).toHaveCount(0);
    await scanA11y(parentPage);

    await parentPage.goto("/students");
    await parentPage.waitForURL("**/portal");
    await parentContext.close();

    await page.goto("/portal");
    await page.waitForURL("http://localhost:5173/");

    const lessonDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Los_Angeles",
    }).format(new Date());

    await page.goto("/calendar");
    await page.getByRole("link", { name: "Schedule lesson" }).click();
    await page.waitForURL("**/lessons/new");
    await page.selectOption("#studentId", { index: 0 });
    await page.fill("#lessonDate", lessonDate);
    await page.fill("#lessonStart", "16:00");
    await page.selectOption("#durationMinutes", "60");
    await page.fill("#lessonLocation", "Library");
    await page.getByRole("button", { name: "Schedule lesson" }).click();
    await page.waitForURL(/\/lessons\/[0-9a-f-]+$/);
    await expect(page.locator("h1").filter({ hasText: "E2E Z." })).toBeVisible();
    await scanA11y(page);

    await page.goto("/calendar");
    await expect(page.getByText("E2E Z.").first()).toBeVisible();
    await page.getByText("E2E Z.").first().click();
    await page.waitForURL(/\/lessons\/[0-9a-f-]+$/);
    await page.fill("#editStart", "17:00");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Lesson updated.")).toBeVisible();
    await page.getByRole("button", { name: "Cancel lesson" }).click();
    await page.fill("#cancelReason", "E2E schedule change");
    await page.getByRole("button", { name: "Yes, cancel lesson" }).click();
    await expect(page.getByText("canceled", { exact: true }).first()).toBeVisible();

    await page.goto("/calendar");
    await page.getByRole("link", { name: "Schedule lesson" }).click();
    await page.waitForURL("**/lessons/new");
    await page.selectOption("#studentId", { index: 0 });
    await page.fill("#lessonDate", lessonDate);
    await page.fill("#lessonStart", "18:00");
    await page.selectOption("#durationMinutes", "60");
    await page.fill("#lessonLocation", "Library");
    await page.getByRole("button", { name: "Schedule lesson" }).click();
    await page.waitForURL(/\/lessons\/[0-9a-f-]+$/);
    await page.fill("#privateNotes", "E2E private note.");
    await page.fill("#sharedSummary", "E2E shared summary.");
    await page.fill("#homework", "E2E homework.");
    await page.getByRole("button", { name: "Complete lesson" }).click();
    await expect(page.getByText("Lesson completed.")).toBeVisible();

    const summaryContext = await browser.newContext();
    const summaryPage = await summaryContext.newPage();
    await summaryPage.goto("/login");
    await summaryPage.fill("#email", parentEmail);
    await summaryPage.fill("#password", password);
    await summaryPage.getByRole("button", { name: "Sign in" }).click();
    await summaryPage.waitForURL("**/portal");
    await summaryPage.locator("a.portal-student-card").filter({ hasText: "E2E Z." }).click();
    await summaryPage.waitForURL(/\/portal\/students\/[0-9a-f-]+$/);
    await expect(summaryPage.getByText("E2E shared summary.")).toBeVisible();
    await expect(summaryPage.getByText("E2E homework.")).toBeVisible();
    await expect(summaryPage.getByText("E2E private note.")).toHaveCount(0);
    await scanA11y(summaryPage);
    await summaryContext.close();

    const until = new Date(`${lessonDate}T12:00:00Z`);
    until.setUTCDate(until.getUTCDate() + 14);
    const repeatUntil = until.toISOString().slice(0, 10);

    await page.goto("/calendar");
    await page.getByRole("link", { name: "Schedule lesson" }).click();
    await page.waitForURL("**/lessons/new");
    await page.selectOption("#studentId", { index: 0 });
    await page.fill("#lessonDate", lessonDate);
    await page.fill("#lessonStart", "19:00");
    await page.selectOption("#durationMinutes", "60");
    await page.fill("#lessonLocation", "Library");
    await page.getByLabel("Repeat weekly").check();
    await page.fill("#repeatUntil", repeatUntil);
    await page.getByRole("button", { name: "Schedule series" }).click();
    await page.waitForURL("**/calendar");
    await expect(page.getByRole("heading", { name: "Active series" })).toBeVisible();
    await expect(page.getByText("E2E Z.").first()).toBeVisible();

    await page.getByRole("button", { name: "End series" }).click();
    await page.getByRole("button", { name: "End series" }).click();
    await expect(page.getByRole("heading", { name: "Active series" })).toHaveCount(0);

    await page.goto(studentUrl);
    await expect(page.getByRole("heading", { name: "E2E Z." })).toBeVisible();

    await page.getByRole("button", { name: "Archive student" }).click();
    await page.getByRole("button", { name: "Yes, archive student" }).click();
    await page.waitForURL("http://localhost:5173/students");

    await page.getByRole("button", { name: "Archived" }).click();
    await expect(page.getByText("E2E Z.")).toBeVisible();
    await expect(page.getByText("Archived", { exact: true }).last()).toBeVisible();
  });
  test("manages weekly availability and exceptions", async ({ page }) => {
    await page.goto("/login");
    await page.fill("#email", ownerEmail);
    await page.fill("#password", password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("http://localhost:5173/");

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Availability" })).toBeVisible();
    await scanA11y(page);

    await page.selectOption("#weekday", "1");
    await page.fill("#startTime", "09:00");
    await page.fill("#endTime", "12:00");
    await page.getByRole("button", { name: "Add window" }).click();
    await expect(page.getByText("09:00–12:00")).toBeVisible();

    await page.fill("#exceptionDate", "2026-12-24");
    await page.fill("#exceptionReason", "E2E holiday");
    await page.getByRole("button", { name: "Add exception" }).click();
    await expect(page.getByText("E2E holiday")).toBeVisible();

    await page.getByRole("button", { name: /Remove Monday 09:00 to 12:00/ }).click();
    await expect(page.getByText("09:00–12:00")).toHaveCount(0);

    await page.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("E2E holiday")).toHaveCount(0);

    await page.getByRole("button", { name: "Generate calendar link" }).click();
    await expect(page.locator(".feed-url")).toContainText("/calendar.ics?token=");
    await page.getByRole("button", { name: "Revoke link" }).click();
    await expect(page.locator(".feed-url")).toHaveCount(0);

    await page.goto("/audit");
    await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
    await scanA11y(page);
  });
  test("creates, sends, and manually marks an invoice paid", async ({ page }) => {
    await page.goto("/login");
    await page.fill("#email", ownerEmail);
    await page.fill("#password", password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("http://localhost:5173/");

    await page.goto("/invoices");
    await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
    await page.getByRole("link", { name: "Create invoice" }).first().click();
    await page.waitForURL("**/invoices/new");

    await page.selectOption("#parentUserId", { index: 1 });
    const eligibleRow = page.locator(".eligible-row").filter({ hasText: "Invoice I." });
    await eligibleRow.waitFor();
    await eligibleRow.locator("input[type=checkbox]").check();
    await page.getByRole("button", { name: "Create invoice" }).click();
    await page.waitForURL(/\/invoices\/[0-9a-f-]+$/);

    await page.getByRole("button", { name: "Send invoice email" }).click();
    await expect(page.getByText("Invoice email sent.")).toBeVisible();

    await page.getByRole("button", { name: "Mark paid manually" }).click();
    await page.fill("#manualNote", "E2E cash");
    await page.getByRole("button", { name: "Confirm manual payment" }).click();
    await expect(page.getByText("Invoice marked paid.")).toBeVisible();
    await expect(page.getByText("paid", { exact: true }).first()).toBeVisible();
  });
});
