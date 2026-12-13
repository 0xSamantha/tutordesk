# TutorDesk

[![CI](https://github.com/0xSamantha/tutordesk/actions/workflows/ci.yml/badge.svg)](https://github.com/0xSamantha/tutordesk/actions/workflows/ci.yml)

TutorDesk is an invite-only tutoring operations app for a solo tutor. It is being built to replace spreadsheets, scattered notes, and manual invoicing with one calm place for scheduling, lesson records, parent updates, and payments.

> **Work in progress.** M0 foundation and the M1.1 student/guardian API are implemented. Scheduling, invitations, the parent portal, billing, email, and production deployment are not. There is no real student data in this repository. Do not treat it as production-ready or compliant with FERPA, COPPA, HIPAA, or SOC 2.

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
- Cross-tenant and role-escalation integration tests
- GitHub Actions CI for format, lint, typecheck, migrations, unit/integration tests, Playwright, build, and audit
- Multi-stage Docker image

Not implemented yet:

- Student-management UI
- Parent invitations and email delivery
- Parent portal
- Availability, lessons, recurrence, and conflict handling
- Lesson notes, summaries, homework, and reminders
- Invoices, Stripe Checkout, webhooks, and receipts
- Audit log, rate limits, exports, backups, and production deployment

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
| `SENTRY_DSN`            | no       | Sentry DSN. Planned for M5.                                                        |
| `RESEND_API_KEY`        | no       | Resend API key. Planned for M1.2.                                                  |
| `EMAIL_FROM`            | no       | Verified sender identity. Planned for M1.2.                                        |
| `STRIPE_SECRET_KEY`     | no       | Stripe server key. Planned for M4.                                                 |
| `STRIPE_WEBHOOK_SECRET` | no       | Stripe webhook signing secret. Planned for M4.                                     |
| `CALENDAR_TOKEN_SECRET` | no       | At least 32 characters. Reserved for signed calendar feeds.                        |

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
- Cross-tenant reads and writes returning `404`
- Parent role escalation returning `403`
- Health endpoints and JSON 404s

Playwright smoke tests start the API and web servers automatically:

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

The OpenAPI document is at [docs/openapi.yaml](docs/openapi.yaml).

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
- Postgres is the only required stateful service. Jobs will use Postgres-backed pg-boss.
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

- The student API has no UI yet.
- Invitations, parent portal, scheduling, billing, email, and ICS feeds are not implemented.
- Password reset is not self-serve.
- The dashboard shows workspace identity and milestone status, not business metrics.
- No production deployment has been performed from this repository.
- No audit log, rate limiting, data export, or backup drill yet.
- The web bundle currently ships as one chunk; route-level splitting is a later optimization.
- No real student data is present.

## Roadmap

1. **M1 — People and access:** student/guardian API is done; invitations, role checks, and the parent portal shell are next.
2. **M2 — Scheduling:** availability, lessons, recurrence, conflicts, cancellation policy.
3. **M3 — Notes and portal:** completion, private/shared notes, homework, reminders.
4. **M4 — Billing:** invoices, Stripe Checkout, webhooks, receipts, manual payments.
5. **M5 — Hardening:** rate limits, audit log, export/delete, Sentry, backups, load and accessibility tests.
6. **M6 — Launch:** domain, live keys, demo workspace, screenshots, runbook, case study.

## Contributing

This is a personal production project. Keep changes small, tested, and scoped to the current milestone. Read [AGENTS.md](AGENTS.md) before making changes.
