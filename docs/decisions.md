# Decisions

## Product defaults

- One workspace per tutoring business. The schema supports multiple workspaces, but the product is invite-only and operationally single-tenant.
- Roles are `owner`, `tutor`, and `parent`. The owner is also a tutor in v1.
- Parents are account holders. Students are records and do not log in in v1.
- The tutor schedules lessons. Parents cannot self-book in v1.
- Cancellation window defaults to 24 hours.
- Lesson rates are integer cents. Each lesson snapshots its rate.
- Invoices are generated on demand from completed, billable lessons and are due in 7 days.
- Payments use Stripe Checkout plus manual cash/Zelle marking. No card data touches the app.
- Currency is USD only. Locale is `en-US`.
- Store instants in UTC. Store IANA time zones alongside them.
- “TutorDesk” is a working name. Domain and logo are undecided.
- Spanish UI is phase 2.
- No student accounts, self-signup, marketplace features, native app, SMS, chat, video, calendar OAuth, file uploads, AI lesson planning, tax engine, or custom card forms in v1.

## M0 technical decisions

- **npm workspaces** instead of a monorepo tool. The repository is small and npm is already the package manager.
- **Express + React SPA** instead of Next.js. The project benefits from an explicit API boundary and conventional server testing.
- **Better Auth** instead of custom auth or a hosted auth vendor. It keeps users, sessions, and accounts in Postgres and supports the invite-only model.
- **Drizzle ORM** with generated SQL migrations. The team already has raw SQL and Postgres experience; Drizzle keeps queries typed without hiding the schema.
- **One process serves API and SPA in production.** This keeps cookies same-origin and reduces deployment surface.
- **Postgres-backed jobs** rather than a separate queue service. M3 uses a reminder outbox worker; pg-boss can replace it later if needed.
- **Neon + Fly.io** as the production target. Neon provides PITR; Fly provides a small Docker deployment with release commands.
- **No public sign-up.** The first owner is created by a CLI script.

## M1.1 decisions

- Student records are owner/tutor-only. The parent portal gets a separate read-only surface later.
- Archiving is a soft delete: `status = archived`, excluded from the default list but available with `status=archived` or `status=all`.
- Student list pagination is cursor-based on `(created_at, id)`.
- Linking a guardian requires an existing active parent membership in the workspace. Invite acceptance will create that membership in M1.2.
- A primary guardian is exclusive: marking one primary clears the flag on the student’s other guardians, and a partial unique index enforces it in Postgres.
- Student and guardian inputs are strict Zod objects; unknown fields are rejected.

## M1.2 decisions

- Only the owner can create or list invites in v1.
- Invites are parent-only in v1.
- Invite tokens are 32 random bytes encoded as base64url, hashed with SHA-256 at rest, single-use, and expire after `INVITE_EXPIRES_DAYS` (default 7).
- Acceptance creates the Better Auth user first, then creates the parent membership and marks the invite accepted in one database transaction. If acceptance fails, the newly created user is removed.
- An email that already belongs to the workspace is rejected with `409 ALREADY_MEMBER`; an existing account that is not a member is rejected with `409 ACCOUNT_EXISTS`.
- Transactional email uses a plain HTML template rendered in `@tutordesk/emails`. React Email’s component package is deprecated, so the project keeps the template as typed HTML instead.
- Email transport is Resend when configured, an in-memory outbox in tests, and a console URL in development. Production fails closed if email is not configured.
- Invite resend and revoke are deferred to a later slice.

## M1.3 decisions

- The student roster uses cursor pagination and active/archived filters.
- Archived students remain addressable by direct URL but are hidden from the default roster.
- Student creation and editing use the same form component, with dollar input converted to integer cents at the edge.
- Guardian linking uses `GET /members?role=parent`; only active parent memberships are eligible.
- The invite form lives on the student detail page for convenience, but an invitation is not tied to a student. The owner links the parent after acceptance.
- Archive is a confirmation step in the UI, not a one-click destructive action.
- There is no unarchive flow yet.

## M1.4 decisions

- Owner/tutor and parent surfaces are separated by role-aware routing, not just hidden navigation.
- Parents landing at `/` are redirected to `/portal`; owners landing at `/portal` are redirected to `/`.
- The parent portal uses dedicated `/api/v1/portal/*` endpoints. It never reuses owner DTOs.
- Parent student DTOs exclude private notes, default rates, and primary tutor IDs.
- Parent portal lists only active students linked through `student_guardians`.
- Shared summaries and invoices are placeholders until M3 and M4.
- Parent self-service profile and notification settings are deferred.

## M2.1 decisions

- Availability is scoped to the signed-in owner/tutor. Multi-tutor assignment is deferred.
- Weekly rules store the workspace timezone unless the request supplies one.
- Overlapping weekly rules on the same weekday are rejected with `409 AVAILABILITY_OVERLAP`.
- Exceptions can be full-day or partial and can add availability or block it.
- The Settings UI supports adding and removing rules/exceptions; in-place rule editing is deferred even though the API supports PATCH.
- Availability is not yet enforced when creating lessons. Lesson conflict checks arrive in M2.2.

## M2.2 decisions

- Lessons store UTC instants plus the workspace timezone; the UI renders the week in the workspace timezone.
- A lesson stores `startsAt` and `endsAt`; duration is an input convenience and is not a separate column.
- The lesson rate is snapshotted from the student default unless the request supplies a rate.
- Student and tutor overlaps are rejected in the service layer and by Postgres exclusion constraints.
- Lesson edits and cancellation use optimistic concurrency with the `version` column; stale writes return `409 VERSION_CONFLICT`.
- Only scheduled lessons can be edited or canceled. Completed/no-show flows arrive with notes and billing.
- Cancellation is owner/tutor-only in M2.2. Parent cancellation policy arrives with the parent lesson view.
- Availability is still not enforced when scheduling; conflict checks are. This is deliberate so single-lesson scheduling can land before availability enforcement.
- The week calendar is a day-column board, not an hour grid. This keeps the implementation accessible and responsive while covering the core workflow.
- Recurring series, ICS feeds, and reminders are deferred.

## M2.3 decisions

- Recurrence is stored as an RFC 5545 RRULE string on `lesson_series`; occurrence rows are materialized into `lessons`.
- The API accepts daily or weekly recurrence, interval, weekdays, an end date, or an occurrence count. The UI currently creates single-weekday weekly series.
- Occurrences are generated as floating local wall times and converted to UTC through the workspace timezone, preserving the local lesson time across DST transitions.
- A new series materializes up to 90 days ahead, capped at 200 occurrences. Automatic extension jobs are deferred.
- Every occurrence is conflict-checked before insertion; any conflict rejects the whole series. Postgres exclusion constraints remain the race-safe backstop.
- Ending a series marks the series ended and cancels future scheduled lessons with `cancelReason = "Series ended"`; past lessons are preserved.
- The calendar lists active series below the week board and supports series-level ending.
- Parent-facing series visibility is deferred.

## M2.4 decisions

- Availability is enforced at lesson and series creation/reschedule time. If the tutor has no weekly rules, scheduling is allowed freely.
- Unavailable exceptions block matching dates; available exceptions can add a window.
- Only the owner can override availability. Forced schedules write an `audit_events` row with no student PII.
- ICS feeds are read-only and expose scheduled/completed lessons only. Canceled lessons are omitted.
- Feed tokens are random, hashed at rest, one active token per user/scope, and revocable. Generating a new link revokes the old one.
- The feed URL is built from `BETTER_AUTH_URL` because the API serves `/calendar.ics`; in production the API and SPA share an origin.
- Tutor feeds include all tutor lessons. Parent feeds include only lessons for students linked through `student_guardians`.
- Feed descriptions contain mode and location only. Private notes, rates, and invoice data are excluded.
- The feed window is the previous 30 days through the next 180 days.
- ICS request URLs are excluded from HTTP request logging so tokens do not enter logs.
- Calendar clients poll the feed; there is no push notification or Google/Apple OAuth integration.

## M3 decisions

- Completing a lesson sets `status = completed` and snapshots private notes, shared summary, homework, and billable state in one versioned write.
- No-show is a separate versioned action with a billable flag.
- Notes can be edited after completion; edits increment the lesson version.
- Parent portal lesson DTOs include only shared summary and homework. Private notes, rates, and tutor IDs are excluded.
- The parent portal shows upcoming scheduled lessons and shared history.
- Reminders use a Postgres outbox (`lesson_reminders`) and an in-process worker instead of pg-boss. This keeps the single-instance deployment simple and testable; pg-boss can replace the worker later without changing the API.
- A reminder is scheduled at `startsAt - workspace.reminder_hours_before` (default 24 hours). Rescheduling resets it; cancel/complete/no-show/end-series cancel it.
- Reminder dispatch is one attempt per run. Failures are recorded in `last_error` but not automatically retried yet.
- Reminder emails go to the tutor and linked guardians and never include private notes.
- Reminder worker claims due rows with `FOR UPDATE SKIP LOCKED` and resets stuck `sending` rows after 15 minutes.

## M4 decisions

- Invoice eligibility is limited to completed lessons and billable no-shows that are not already linked to an invoice.
- Invoice numbers are generated per workspace under a workspace row lock: `${prefix}-${four-digit sequence}`.
- Issue date is the current UTC date; due date is issue date plus the workspace payment terms.
- Invoice totals are always server-computed. Tax and discounts remain zero in v1.
- Voiding an invoice releases its lessons for re-invoicing. Paid invoices cannot be voided.
- Manual payments record a payment row and send a receipt; card data never touches the app.
- Stripe Checkout uses a server-created session, metadata carrying invoice/workspace IDs, and a hosted Checkout page.
- Stripe webhooks are mounted before JSON parsing and verified against `STRIPE_WEBHOOK_SECRET`.
- Webhook event IDs are recorded in `stripe_events`; duplicate events are acknowledged without reprocessing.
- Payment amounts are checked against the stored invoice total before marking paid.
- Receipt emails are best-effort after payment; a failed receipt does not roll back a successful payment.
- Refund events void the invoice and release its lessons. There is no dedicated refund UI.
- Parent portal invoice access is scoped to `invoices.parent_user_id`; parents cannot see another guardian’s invoices.
- Stripe is optional for local/manual use; checkout and webhooks return `503 STRIPE_NOT_CONFIGURED` without keys.

## M5 decisions

- Sensitive mutations write append-only audit rows with actor, action, entity, IP, and user agent. Metadata never includes private notes, summaries, homework, emails, addresses, or payment details.
- The audit log is owner-only with cursor pagination and action/entity/date filters. Cross-workspace audit access is denied.
- Rate limiting uses Postgres-backed fixed-window counters with SHA-256 hashed keys. Limiters fail open on infrastructure errors and return `429` with `Retry-After` when exhausted.
- Limits cover auth-sensitive routes, general authenticated API traffic, invite acceptance, checkout, exports, deletions, and calendar feeds. Stripe webhooks remain signature-protected and exempt.
- Parent export returns only shared data and the parent’s invoices/payments. Owner workspace export includes private workspace data.
- Parent account deletion requires password re-entry, revokes sessions/accounts, removes guardian links, and anonymizes the user row so invoice references remain valid.
- Workspace deletion requires the slug and password, hard-deletes workspace tenant data, and deletes member users that are left orphaned.
- Sentry is optional API/web error reporting. No DSN means no-op. Request cookies, headers, and bodies are stripped before sending.
- Backup/restore scripts use local Docker Postgres or a PostgreSQL 16 client. The restore drill targets a scratch database and refuses to restore into `DATABASE_URL`.
- Load testing uses a 10k-lesson seed and autocannon with a p97.5 target under 300 ms. Accessibility checks use axe on key owner and parent routes.

## M6 launch decisions

- Fly.io runs one Docker image with the API, built SPA, and bundled migration release command.
- Keep at least one machine running so the in-process reminder worker continues processing.
- Neon provides pooled runtime connections and a direct migration connection.
- Production secrets are set with `fly secrets set`; none belong in `fly.toml` or the frontend.
- The demo seed is synthetic and idempotent for the `demo-tutoring` workspace. Demo credentials are environment-configurable and must be rotated or disabled after portfolio review.
- Launch remains blocked on Fly/Neon/Stripe/Resend/Sentry/DNS credentials and a final privacy/terms review.
- No live keys, production data, or real student information are committed.

## Open decisions

1. Should TutorDesk eventually support multiple tutors?
2. Should parents self-book available slots, or only request and cancel?
3. Is invoicing per lesson, weekly, or monthly?
4. Should no-shows be billable by default?
5. Will production use Stripe live mode at launch or test mode with a demo workspace?
6. What is the final product name and domain?
7. Does Spanish ship at launch or later?
8. Will students ever receive read-only logins?

Until answered, follow the defaults above.
