# TutorDesk

[![CI](https://github.com/0xSamantha/tutordesk/actions/workflows/ci.yml/badge.svg)](https://github.com/0xSamantha/tutordesk/actions/workflows/ci.yml)

TutorDesk is an invite-only tutoring operations app for a solo tutor. It is being built to replace spreadsheets, scattered notes, and manual invoicing with one calm place for scheduling, lesson records, parent updates, and payments.

> **Work in progress.** M1–M5 are complete and M6 launch preparation is in place. Live deployment is pending provider credentials and final review. There is no real student data in this repository. Do not treat it as production-ready or compliant with FERPA, COPPA, HIPAA, or SOC 2.

## Table of contents

- [Purpose](#purpose)
- [Screenshots](#screenshots)
- [Current status](#current-status)
- [Requirements](#requirements)
- [Setup](#setup)
- [Environment variables](#environment-variables)
- [Development](#development)
- [Tests](#tests)
- [Typecheck, lint, format, build](#typecheck-lint-format-build)
- [API contract](#api-contract)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Database migrations](#database-migrations)
- [Security notes](#security-notes)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)

## Purpose

TutorDesk is for one tutor running a small tutoring practice. The intended core loop is:

1. Invite a parent.
2. Add a student.
3. Schedule a lesson.
4. Complete the lesson with private notes and a parent-visible summary.
5. Generate an invoice.
6. Let the parent pay online.
7. Keep the dashboard current.

Parents are account holders. Students are records and do not log in in v1. Private tutor notes are never sent to the parent portal.

## Screenshots

These are from a local development workspace with synthetic data.

![TutorDesk sign-in screen](docs/screenshots/login.jpg)

![TutorDesk dashboard](docs/screenshots/dashboard.jpg)

![TutorDesk parent invitation](docs/screenshots/accept-invite.jpg)

![TutorDesk student roster](docs/screenshots/students.jpg)

![TutorDesk student detail](docs/screenshots/student-detail.jpg)

![TutorDesk parent portal](docs/screenshots/parent-portal.jpg)

![TutorDesk parent student view](docs/screenshots/parent-student.jpg)

![TutorDesk availability settings](docs/screenshots/availability.jpg)

![TutorDesk week calendar](docs/screenshots/calendar.jpg)

![TutorDesk lesson detail](docs/screenshots/lesson-detail.jpg)

![TutorDesk recurring series](docs/screenshots/calendar-series.jpg)

![TutorDesk calendar feed](docs/screenshots/settings-feed.jpg)

![TutorDesk lesson notes](docs/screenshots/lesson-notes.jpg)

![TutorDesk parent shared summary](docs/screenshots/parent-shared.jpg)

![TutorDesk invoices](docs/screenshots/invoices.jpg)

![TutorDesk invoice detail](docs/screenshots/invoice-detail.jpg)

![TutorDesk parent invoices](docs/screenshots/portal-invoices.jpg)

## Current status

Implemented:

- npm-workspace monorepo with React, Express, and shared TypeScript packages
- PostgreSQL 16 schema and Drizzle migrations
- Better Auth email/password sessions
- Invite-only owner creation through a CLI
- Tenant-aware workspace membership
- `/health` and `/ready` endpoints
- Security headers, CORS allowlist, request IDs, structured logs, and generic error responses
- React shell with a sign-in screen, protected dashboard, and placeholder routes
- Student list/create/read/update/archive API with cursor pagination
- Guardian list/link/unlink API for existing parent accounts
- Owner-only parent invitations with hashed single-use tokens
- Public invite validation and acceptance flow
- Transactional invite email through Resend, with test outbox and local console transports
- Separate parent portal with role-based routing
- Parent overview with only linked students
- Parent student view with shared-summary and invoice placeholders; no private notes or rates
- Weekly availability rules with overlap rejection
- Dated availability exceptions for days off and extra hours
- Availability settings UI with timezone-aware time inputs
- Week calendar with lesson cards and week navigation
- Single lesson creation from the calendar or a day slot
- Lesson detail with reschedule, status, and cancellation
- Student and tutor conflict checks plus database exclusion constraints
- Optimistic lesson version checks for edits and cancellation
- Weekly recurring lesson series with 90-day materialization
- DST-aware local wall-time generation and readable series summaries
- Active series list with series-level ending
- Availability enforcement on lesson and series creation/rescheduling
- Owner-only availability override with audit events
- Tokenized read-only ICS feeds for tutors and parents
- Lesson completion, no-show marking, and note editing
- Private notes separated from parent-visible summaries and homework
- Parent portal lesson list with upcoming lessons and shared history
- Timed lesson reminders sent to the tutor and linked guardians
- Append-only audit log for sensitive mutations, with owner-only UI
- Postgres-backed rate limits on auth, API, checkout, exports, and calendar feeds
- Parent data export/account deletion and owner workspace export/deletion
- Sentry API/web error reporting with PII scrubbing
- Local backup/restore scripts and a completed restore drill
- 10k-lesson load smoke test and axe accessibility checks
- Fly deployment config, launch checklist, demo seed, and case study
- Sequential invoices generated from completed/billable no-show lessons
- Server-computed totals and per-workspace invoice numbering
- Invoice send, void, and manual paid flows
- Stripe Checkout sessions and signed, idempotent webhooks
- Payment receipts and parent portal invoice payment
- Cross-tenant and role-escalation integration tests
- GitHub Actions CI for format, lint, typecheck, migrations, unit/integration tests, Playwright, build, and audit
- Multi-stage Docker image

Not implemented yet:

- Parent self-service settings
- Availability rule editing in the UI
- Tax calculation, partial payments, and invoice PDFs
- Live deployment, custom domain, live Stripe/Resend/Sentry keys, and provider-side backups

## Requirements

- Node 22 LTS or newer
- npm 10 or newer
- Docker with Compose for local PostgreSQL
- A GitHub account if you want to run CI
- No external services are required for local setup

## Setup

From a clean clone:

```bash
cp .env.example .env
```

Generate two strong secrets and put them in `.env`:

```bash
openssl rand -hex 32
openssl rand -hex 32
```

Set `BETTER_AUTH_SECRET` and `CALENDAR_TOKEN_SECRET` to those values.

Install dependencies, start Postgres, and apply migrations:

```bash
npm install
npm run db:up
npm run db:migrate
```

Create the first owner and workspace:

```bash
npm run create-owner -- \
  --email you@example.com \
  --name "Your Name" \
  --workspace "Your Tutoring Business"
```

Use `OWNER_PASSWORD` instead of `--password` if you do not want the password in shell history:

```bash
OWNER_PASSWORD='a-long-password' npm run create-owner -- \
  --email you@example.com \
  --name "Your Name" \
  --workspace "Your Tutoring Business"
```

Start the API and web app:

```bash
npm run dev
```

Open <http://localhost:5173> and sign in. The API listens on <http://localhost:4000>. Local PostgreSQL is published on port `5433`.

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env`.

| Variable                | Required | Description                                                                        |
| ----------------------- | -------- | ---------------------------------------------------------------------------------- |
| `NODE_ENV`              | no       | `development`, `test`, or `production`. Defaults to `development`.                 |
| `PORT`                  | no       | API port. Defaults to `4000`.                                                      |
| `DATABASE_URL`          | yes      | Pooled PostgreSQL connection string used by the app. Local default is port `5433`. |
| `DIRECT_DATABASE_URL`   | no       | Direct PostgreSQL connection for migrations. Falls back to `DATABASE_URL`.         |
| `BETTER_AUTH_SECRET`    | yes      | At least 32 characters. Used to sign sessions and tokens.                          |
| `BETTER_AUTH_URL`       | yes      | Public API origin, for example `http://localhost:4000`.                            |
| `WEB_ORIGIN`            | yes      | Browser origin allowed by CORS, for example `http://localhost:5173`.               |
| `APP_BASE_URL`          | yes      | Public app origin used in links.                                                   |
| `LOG_LEVEL`             | no       | Pino log level. Defaults to `info`.                                                |
| `SENTRY_DSN`            | no       | API Sentry DSN.                                                                    |
| `SENTRY_ENVIRONMENT`    | no       | Sentry environment label.                                                          |
| `SENTRY_RELEASE`        | no       | Sentry release identifier.                                                         |
| `VITE_SENTRY_DSN`       | no       | Web Sentry DSN.                                                                    |
| `RATE_LIMIT_ENABLED`    | no       | Enable Postgres-backed rate limits. Defaults to `true`.                            |
| `RESEND_API_KEY`        | no       | Resend API key used for invitation email.                                          |
| `EMAIL_FROM`            | no       | Verified sender identity used for invitation email.                                |
| `STRIPE_SECRET_KEY`     | no       | Stripe server key. Planned for M4.                                                 |
| `STRIPE_WEBHOOK_SECRET` | no       | Stripe webhook signing secret. Planned for M4.                                     |
| `CALENDAR_TOKEN_SECRET` | no       | At least 32 characters. Reserved for signed calendar feeds.                        |
| `INVITE_EXPIRES_DAYS`   | no       | Invitation lifetime in days. Defaults to `7`.                                      |

## Development

| Command                                   | Purpose                                                  |
| ----------------------------------------- | -------------------------------------------------------- |
| `npm run dev`                             | API and Vite dev server together                         |
| `npm run build`                           | Build the API bundle and web client                      |
| `npm start`                               | Run the built API; in production it serves the built SPA |
| `npm run db:up` / `npm run db:down`       | Start or stop local Postgres                             |
| `npm run db:reset`                        | Recreate the local database volume and migrate           |
| `npm run db:generate`                     | Generate a Drizzle migration from the schema             |
| `npm run db:migrate`                      | Apply migrations                                         |
| `npm run create-owner`                    | Create the first owner and workspace                     |
| `npm run db:backup`                       | Write a custom-format database dump                      |
| `npm run db:restore`                      | Restore a dump into a scratch database                   |
| `npm run load:seed`                       | Seed 10,000 lessons for load testing                     |
| `npm run load:smoke`                      | Run autocannon against lesson/student/invoice reads      |
| `npm run demo:seed`                       | Seed a synthetic demo workspace and accounts             |
| `./scripts/deploy.sh`                     | Run checks and deploy to Fly (paid always-on option)     |
| `./scripts/smoke-prod.sh`                 | Smoke-test a deployed origin                             |
| `npm run lint`                            | ESLint                                                   |
| `npm run format` / `npm run format:check` | Prettier                                                 |
| `npm run typecheck`                       | TypeScript across workspaces                             |
| `npm test`                                | Vitest workspace tests                                   |
| `npm run test:e2e`                        | Playwright smoke tests                                   |

Local ports:

- Web: `http://localhost:5173`
- API: `http://localhost:4000`
- PostgreSQL: `localhost:5433`

## Tests

Start Postgres before running the API integration tests:

```bash
npm run db:up
npm run db:migrate
npm test
```

The API suite uses a real PostgreSQL database. It creates unique users/workspaces for each run and removes them afterward. It covers:

- Owner/tutor student CRUD and archive behavior
- Strict input validation and unknown-field rejection
- Cursor pagination
- Guardian link/update/unlink and primary-guardian enforcement
- Invite creation, duplicate prevention, public validation, acceptance, reuse, expiry, and existing-account rejection
- Transactional invite email rendering and test outbox
- Parent portal returns only linked students and hides private fields/rates
- Availability rule CRUD, overlap rejection, and exceptions
- Lesson create/list/detail/reschedule/cancel and range filtering
- Student and tutor conflict rejection with typed errors
- Version conflicts and non-cancelable statuses
- Recurring series creation, DST wall-time preservation, conflict rejection, and series ending
- Availability enforcement, owner override, and audit events
- Tutor/parent ICS feeds, linked-student filtering, token revocation, and private-note exclusion
- Lesson completion, note editing, no-show, and parent shared-only lesson data
- Reminder scheduling, rescheduling, cancellation, dispatch, and private-note exclusion
- Invoice eligibility, numbering, totals, double-invoice prevention, voiding, and manual payment
- Signed Stripe webhooks, idempotent replay, payment rows, and receipt email
- Audit writes, owner-only audit access, action filters, and cursor pagination
- Rate-limit allow/deny behavior, reset windows, and `429` headers
- Parent/workspace exports and deletion/anonymization behavior
- Cross-tenant reads and writes returning `404`
- Parent role escalation returning `403`
- Health endpoints and JSON 404s

Playwright tests start the API and web servers automatically. They cover sign-in, the invalid-invitation state, a full student create/edit/guardian-link flow, parent portal access and role separation, availability editing, lesson scheduling, rescheduling, cancellation, completion with shared notes, recurring series creation/ending, calendar feed generation/revocation, invoice creation/send/manual payment, and axe checks on key routes:

```bash
npm run test:e2e
```

The browser must be installed once:

```bash
npx playwright install chromium
```

## Typecheck, lint, format, build

```bash
npm run format:check
npm run lint
npm run typecheck
npm run build
```

CI runs all of these, applies migrations against a PostgreSQL service, runs the API and web tests, installs Chromium, runs Playwright, and audits production dependencies.

## API contract

All routes are under `/api/v1` except health, readiness, auth, and the future Stripe webhook. Authentication uses the Better Auth session cookie. State-changing requests use JSON.

Error shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request is invalid.",
    "details": [{ "path": "lastInitial", "message": "Use one or two letters." }],
    "requestId": "…"
  }
}
```

Status codes:

- `400` validation or invalid cursor
- `401` not signed in
- `403` signed in without the required role
- `404` missing resource or another workspace’s resource
- `409` future optimistic-concurrency conflict
- `500` generic server error with no stack trace or database message

### Implemented endpoints

| Method   | Path                                            | Access       | Purpose                                        |
| -------- | ----------------------------------------------- | ------------ | ---------------------------------------------- |
| `GET`    | `/health`                                       | public       | Liveness                                       |
| `GET`    | `/ready`                                        | public       | Database readiness                             |
| `GET`    | `/api/v1/me`                                    | signed in    | Current user and active memberships            |
| `GET`    | `/api/v1/workspace`                             | owner, tutor | Current workspace settings                     |
| `GET`    | `/api/v1/students`                              | owner, tutor | List students with `status`, `limit`, `cursor` |
| `POST`   | `/api/v1/students`                              | owner, tutor | Create a student                               |
| `GET`    | `/api/v1/students/:studentId`                   | owner, tutor | Read a student and guardians                   |
| `PATCH`  | `/api/v1/students/:studentId`                   | owner, tutor | Update a student                               |
| `DELETE` | `/api/v1/students/:studentId`                   | owner, tutor | Archive a student                              |
| `GET`    | `/api/v1/students/:studentId/guardians`         | owner, tutor | List guardians                                 |
| `POST`   | `/api/v1/students/:studentId/guardians`         | owner, tutor | Link an existing parent account                |
| `DELETE` | `/api/v1/students/:studentId/guardians/:userId` | owner, tutor | Unlink a guardian                              |

Sign in with curl:

```bash
curl -i -c cookies.txt \
  -H 'content-type: application/json' \
  -H 'origin: http://localhost:5173' \
  -d '{"email":"you@example.com","password":"your-password"}' \
  http://localhost:4000/api/auth/sign-in/email
```

List students:

```bash
curl -s -b cookies.txt \
  'http://localhost:4000/api/v1/students?limit=20&status=active'
```

Create a student:

```bash
curl -s -b cookies.txt \
  -H 'content-type: application/json' \
  -d '{"firstName":"Mia","lastInitial":"R","subjects":["Algebra 1"],"defaultRateCents":6000}' \
  http://localhost:4000/api/v1/students
```

Invite a parent:

```bash
curl -s -b cookies.txt \
  -H 'content-type: application/json' \
  -d '{"email":"parent@example.com"}' \
  http://localhost:4000/api/v1/invites
```

The student detail page also includes invite and guardian-linking forms, so this workflow can be done without curl.

In development without `RESEND_API_KEY`, the API prints the invite URL to the terminal. With Resend configured, the parent receives the email instead. Tests use an in-memory outbox.

The OpenAPI document is at [docs/openapi.yaml](docs/openapi.yaml).

## Launch

Launch preparation lives in [docs/launch-checklist.md](docs/launch-checklist.md). For a no-card demo, use **Render Free + Neon Free** via `render.yaml`. Fly.io is optional for a paid always-on deployment.

Render free web services spin down after 15 idle minutes, so lesson reminders pause while the service sleeps. That is acceptable for a portfolio demo; a paid always-on service is required for dependable reminders.

The case study is at [docs/CASE_STUDY.md](docs/CASE_STUDY.md). Privacy and terms drafts are at [docs/privacy.md](docs/privacy.md) and [docs/terms.md](docs/terms.md); have them reviewed before collecting real student data.

Seed a synthetic demo workspace with:

```bash
npm run demo:seed
```

The script prints the demo owner and parent credentials. Rotate or disable them after portfolio review.

## Architecture

```
Browser (React SPA)
  |  HTTPS, HttpOnly session cookie
  v
Express API (Node 22)
  |-- PostgreSQL 16 (Drizzle)
  |-- Better Auth tables in the same database
  |-- workspace-scoped repositories
  |-- /health and /ready
  v
Built React SPA served by the same process in production
```

Key decisions:

- One process serves the API and SPA in production so cookies stay same-origin.
- Postgres is the only required stateful service. Reminders use a Postgres outbox worker; pg-boss can replace it later if the app scales beyond one instance.
- Every tenant-owned table carries `workspace_id`; repository code scopes reads and writes.
- The UI is never the authorization boundary.
- Private tutor notes and parent-visible summaries are separate columns.
- Money is integer cents. Instants are UTC `timestamptz`.
- Scheduling overlaps will be enforced with Postgres exclusion constraints.
- Stripe Checkout will handle card data; the app will never accept raw card details.

See [docs/architecture.md](docs/architecture.md) for the target topology and [docs/decisions.md](docs/decisions.md) for assumptions.

## Project structure

```
apps/web              React SPA, auth screen, protected shell
apps/api              Express API, Better Auth, routes, repositories, owner/migrate CLIs
packages/db           Drizzle schema, client, migrations
packages/shared       Zod schemas plus money and time helpers
packages/emails       Transactional email package (later milestone)
e2e                   Playwright smoke tests
docs                  Architecture, decisions, runbook, OpenAPI
.github/workflows     CI
Dockerfile            Multi-stage production image
docker-compose.yml    Local PostgreSQL 16
```

## Database migrations

The schema is in `packages/db/src/schema.ts`; generated SQL migrations are in `packages/db/migrations/`.

```bash
npm run db:generate   # after changing the schema
npm run db:migrate    # apply pending migrations
npm run db:reset      # destructive local reset + migrate
```

Migration `0000` creates the schema, Better Auth tables, enums, indexes, and scheduling exclusion constraints. Migration `0001` adds a partial unique index for one primary guardian per student.

The production Docker image includes the bundled migration script:

```bash
node apps/api/dist/scripts/migrate.js
```

No seed data is defined. The owner CLI creates the first workspace.

## Security notes

- Invite-only access; no public sign-up endpoint.
- Passwords are handled by Better Auth, never by custom hashing code.
- Session cookies are HttpOnly, Secure in production, and SameSite=Lax.
- Inputs are validated with strict Zod schemas.
- Student and guardian routes require an active owner/tutor membership.
- Cross-tenant resource IDs return `404`; parent role escalation returns `403`.
- Errors return a stable code and request ID without stack traces or database messages.
- Logs redact cookies, authorization headers, passwords, and tokens.
- Helmet sets CSP, HSTS, frame, and content-type protections.
- CORS is allowlisted to the configured web origin.
- `.env` is gitignored; `.env.example` contains names and placeholders only.
- The product is designed for minors’ data minimization: parent-owned accounts, no student logins, and no student photos or chat.

TutorDesk does not claim HIPAA, FERPA, COPPA, or SOC 2 compliance.

## Known limitations

- Stripe Checkout requires `STRIPE_SECRET_KEY`; webhooks require `STRIPE_WEBHOOK_SECRET`. Manual payments work without Stripe.
- Invoice tax is always zero; there is no partial payment, discount UI, or PDF invoice generation.
- Stripe refunds are recorded by voiding the invoice and releasing its lessons; there is no refund workflow UI.
- Reminders use a Postgres outbox worker with one attempt per reminder; failed sends are recorded but not retried automatically.
- Reminder timing uses the workspace `reminder_hours_before` value and has no per-lesson override UI.
- Availability is enforced only when weekly rules exist; a tutor with no rules can schedule freely.
- Availability rules can be added and removed in the UI, but not edited in place yet.
- Recurring series materialize 90 days ahead; automatic extension jobs are not implemented.
- The UI creates single-weekday weekly series; the API supports daily/weekly rules and multiple weekdays.
- ICS feeds cover the previous 30 days and next 180 days, and exclude canceled lessons.
- The parent portal shows upcoming lessons, shared history, and invoice payment; there is no parent invoice detail line-item view.
- Parent self-service profile and notification settings are not implemented.
- Student search, bulk import, and unarchive are not implemented.
- Invite resend and revoke are not implemented.
- Password reset is not self-serve.
- The dashboard shows workspace identity and milestone status, not business metrics.
- No production deployment has been performed from this repository. Fly, Neon, Stripe, Resend, Sentry, and DNS credentials are required.
- Rate limits are tuned for a single-instance app; revisit thresholds under real traffic.
- Sentry is optional and no-ops without a DSN. Source-map upload needs Sentry org/project/auth-token secrets.
- Backup scripts target local Docker Postgres or a PostgreSQL 16 client; production Neon PITR remains a platform setting to configure at launch.
- Parent deletion anonymizes the account and retains invoice references; workspace deletion hard-deletes tenant data.
- Audit metadata is deliberately minimal and append-only but has no external tamper-evident storage.
- Load results are local and single-instance; see `docs/performance.md`.
- The web bundle currently ships as one chunk; route-level splitting is a later optimization.
- No real student data is present.

## Roadmap

1. **M1 — People and access:** complete.
2. **M2 — Scheduling:** complete.
3. **M3 — Notes and portal:** complete. Completion, private/shared notes, homework, reminders, and parent shared lesson history are done.
4. **M4 — Billing:** complete. Invoices, Stripe Checkout, webhooks, receipts, and manual payments are done.
5. **M5 — Hardening:** complete. Audit log, rate limits, export/delete, Sentry, backups, load, and accessibility checks are done.
6. **M6 — Launch:** preparation complete; live deployment, domain, provider keys, and final portfolio review remain.

## Contributing

This is a personal production project. Keep changes small, tested, and scoped to the current milestone. Read [AGENTS.md](AGENTS.md) before making changes.

## License

TutorDesk is licensed under the **GNU General Public License v3.0 only** (`GPL-3.0-only`). See [LICENSE](LICENSE).
