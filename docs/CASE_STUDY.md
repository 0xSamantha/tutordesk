# TutorDesk case study

## Problem

A solo tutor runs the business side of tutoring across calendars, notes, texts, and spreadsheets. Parent updates are scattered, invoices are manual, and private teaching notes risk leaking into parent-facing communication.

## Product

TutorDesk is an invite-only operations app for one tutoring practice. The owner manages students, availability, lessons, notes, invoices, and payments. Parents get a separate portal that shows only their linked students, upcoming lessons, shared summaries, homework, and invoices.

Core workflow:

1. Invite a parent.
2. Add a student and link the guardian.
3. Set weekly availability and exceptions.
4. Schedule a single lesson or recurring series.
5. Complete the lesson with private notes and a parent-visible summary.
6. Generate an invoice from completed lessons.
7. Send the invoice or share a Stripe Checkout link.
8. Parent pays; receipt and audit history update.

## Architecture

- React 19 + Vite SPA
- Express 5 + TypeScript API
- PostgreSQL 16 with Drizzle ORM and SQL migrations
- Better Auth sessions and invite-only accounts
- Postgres-backed reminder outbox and rate-limit counters
- Resend transactional email
- Stripe Checkout + signed webhooks
- Sentry error reporting
- One Docker image on Fly.io, serving API and built SPA together

The API owns authorization. Tenant-owned tables carry `workspace_id`; repository code scopes every read and write. Cross-tenant IDs return `404`. Parent DTOs never include private notes, rates, or tutor IDs.

## Hard parts

### Scheduling correctness

- Postgres exclusion constraints prevent tutor and student double-booking.
- Recurrence uses RFC 5545 RRULE, materialized 90 days ahead.
- Occurrences are generated as local wall times and converted through the workspace timezone, preserving 9:00 AM across DST transitions.
- Ending a series cancels future scheduled lessons and preserves history.

### Privacy boundaries

- Private notes, shared summaries, and homework are separate columns.
- Parent portal queries select only shared fields.
- ICS feeds expose mode/location only and exclude canceled lessons.
- Audit metadata excludes names, emails, notes, and payment details.

### Money

- Invoice totals are always server-computed.
- Invoice numbers are per-workspace and generated under a row lock.
- Lessons can be invoiced once; voiding releases them for re-invoicing.
- Stripe webhook events are idempotent and amounts are checked against the invoice.

### Hardening

- Audit log for sensitive mutations.
- Postgres-backed rate limits on auth, checkout, exports, and feeds.
- Parent export/account deletion and owner workspace export/deletion.
- Backup/restore scripts with a completed scratch-database drill.
- 10k-lesson load smoke test.
- Axe checks on key owner and parent routes.

## Verification

- Unit and integration tests across auth, RBAC, students, invites, availability, lessons, recurrence, notes, reminders, invoices, Stripe webhooks, audit, rate limits, exports, and deletion.
- Playwright covers the owner workflow, parent portal, recurring series, invoice payment, and accessibility scans.
- CI runs format, lint, typecheck, migrations, API tests, browser tests, production build, Docker build, and dependency audit.

## Tradeoffs

- Single-tenant operation with multi-workspace-ready schema.
- Postgres outbox instead of pg-boss for reminders; simpler for one instance, replaceable later.
- Day-column week calendar rather than a minute grid; accessible and responsive.
- Plain HTML email templates instead of a deprecated component package.
- No tax engine, partial payments, or invoice PDFs in v1.
- Stripe is optional; manual payments work without it.

## What I would do next

1. Production launch, custom domain, live Stripe/Resend/Sentry keys.
2. Automated recurring-series extension beyond 90 days.
3. Per-lesson reminder overrides and retry controls.
4. Parent invoice line-item detail.
5. Rate-limit tuning against real traffic.
6. Accessibility and load re-runs after launch.
