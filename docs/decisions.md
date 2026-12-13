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
- **Postgres-backed jobs with pg-boss** later, rather than a separate queue service.
- **Neon + Fly.io** as the production target. Neon provides PITR; Fly provides a small Docker deployment with release commands.
- **No public sign-up.** The first owner is created by a CLI script.

## M1.1 decisions

- Student records are owner/tutor-only. The parent portal gets a separate read-only surface later.
- Archiving is a soft delete: `status = archived`, excluded from the default list but available with `status=archived` or `status=all`.
- Student list pagination is cursor-based on `(created_at, id)`.
- Linking a guardian requires an existing active parent membership in the workspace. Invite acceptance will create that membership in M1.2.
- A primary guardian is exclusive: marking one primary clears the flag on the student’s other guardians, and a partial unique index enforces it in Postgres.
- Student and guardian inputs are strict Zod objects; unknown fields are rejected.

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
