# Architecture

## Current M1.1 shape

```
Browser (React SPA)
  |  HTTPS, HttpOnly session cookie
  v
Express API (Node 22)
  |-- PostgreSQL 16 (Drizzle)
  |-- Better Auth tables in the same database
  |-- workspace-scoped student/guardian repositories
  |-- /health and /ready
  v
Static SPA build in production
```

## Target production shape

```
Browser
  |
  v
Fly.io: one Docker image
  |-- Express API
  |-- built React SPA
  |-- release command: bundled migration script
  |
  |-- Neon PostgreSQL (pooled app connection, direct migration connection)
  |-- pg-boss jobs
  |-- Resend email
  |-- Stripe Checkout and webhooks
  |-- Sentry
```

## Boundaries

- `apps/web` renders. It does not enforce authorization.
- `apps/api` owns sessions, authorization, validation, business rules, and database access.
- `packages/shared` owns Zod input schemas and money/time helpers used by both sides.
- `packages/db` owns the schema, migrations, and database client.
- `packages/emails` owns transactional email templates.

## Tenant model

Every tenant-owned table has `workspace_id`. Repository functions must require a workspace scope and an actor. A resource that belongs to another workspace must be indistinguishable from a missing resource: return 404, not 403.

The UI may hide controls, but hiding is not authorization.

## Data rules

- IDs: UUIDv4 for domain rows; text IDs for Better Auth.
- Money: integer cents.
- Instants: `timestamptz` in UTC.
- Dates: `date` for invoice issue/due and availability exceptions.
- Time zones: IANA strings.
- Private tutor notes are separate columns from parent-visible summaries.
- Invoice line items snapshot descriptions and amounts. Never recompute historical invoices from current rates.
- Lesson invoicing is guarded by `lessons.invoice_id`; voiding clears it in a transaction.

## Scheduling constraints

- `ends_at > starts_at`.
- No overlapping lessons for the same tutor.
- No overlapping lessons for the same student.
- Recurrence is RFC 5545 RRULE, materialized 90 days ahead.
- Postgres exclusion constraints enforce overlap; application code pre-checks for friendly errors.

## Failure behavior

- Database unavailable: `/ready` returns 503; API stays up; requests return generic 503/500 errors.
- Stripe webhook duplicate: ignored via `stripe_events.event_id`.
- Email provider failure: job retries with backoff; notification log records the failure.
- Migration failure: release stops; previous release remains available for rollback.

## Deferred

- Row-level security as defense-in-depth.
- Google Calendar and Zoom integrations.
- File attachments.
- Multi-tutor assignment and marketplace matching.
- Student logins.
- Tax calculation.
