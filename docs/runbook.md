# Runbook

This runbook covers local development, health checks, migrations, and the intended production deployment. Deployment, billing, email, and jobs are still being built.

## Local setup

```bash
cp .env.example .env
npm install
npm run db:up
npm run db:migrate
npm run create-owner -- --email you@example.com --name "Your Name" --workspace "Your Tutoring Business"
npm run dev
```

## Health checks

- Liveness: `GET /health`
- Readiness: `GET /ready` (checks Postgres)

## Database migrations

Migration `0000` creates the schema and scheduling constraints. Migration `0001` adds the one-primary-guardian index. Migration `0002` adds lesson reminders, `0003` makes payment deletion cascade, and `0004` adds rate-limit counters.

Development:

```bash
npm run db:generate
npm run db:migrate
```

Production release command:

```bash
node apps/api/dist/scripts/migrate.js
```

Never run destructive migrations without a fresh backup.

## Deploy

Target: Fly.io app plus Neon Postgres.

1. Set production secrets with `fly secrets set`.
2. Deploy the Docker image.
3. Release command applies migrations.
4. Smoke test `/health`, `/ready`, `/login`, and one authenticated dashboard load.
5. Check Sentry and the uptime monitor.

## Rollback

1. Roll back the Fly release to the previous image.
2. Do not reverse migrations automatically. Apply a forward fix or restore from backup.
3. Confirm `/ready` and a sign-in.

## Stripe webhook failure

1. Check the Stripe dashboard event log.
2. Verify `STRIPE_WEBHOOK_SECRET`.
3. Replay the event after fixing the handler.
4. Confirm the event ID is present once in `stripe_events` and the invoice/payment rows are correct.

## Email outage

1. Check Resend status and API key.
2. Inspect `notification_log` for failed jobs.
3. Retry failed jobs from pg-boss once the provider is healthy.
4. Do not mark an invoice sent if the email failed.

## Reminder worker

- The reminder worker runs inside the API process and checks `lesson_reminders` every 60 seconds.
- `pending` rows are claimed with `FOR UPDATE SKIP LOCKED`; stuck `sending` rows reset after 15 minutes.
- Failed sends remain `failed` with `last_error` and are not retried automatically.
- If reminders stop, check the API process, `/ready`, and the `lesson_reminders` table before resending manually.

## Calendar feeds

- Feed tokens are hashed at rest and have no plaintext recovery.
- Generating a new link revokes the old one for that user and scope.
- Revoke all links with `DELETE /api/v1/calendar/token`.
- ICS request URLs are excluded from request logs so tokens do not enter logs.

## Backup and restore commands

```bash
npm run db:backup
```

The backup script uses the local `tutordesk-db` container when present, otherwise `pg_dump` from a PostgreSQL 16 client. Dumps are written to `backups/` and ignored by git.

Restore only into a scratch database:

```bash
docker exec tutordesk-db createdb -U tutordesk tutordesk_restore
BACKUP_FILE=backups/<file>.dump \
RESTORE_DATABASE_URL=postgres://tutordesk:tutordesk@localhost:5433/tutordesk_restore \
DATABASE_URL=postgres://tutordesk:tutordesk@localhost:5433/tutordesk \
CONFIRM_RESTORE=RESTORE npm run db:restore
```

The script refuses to restore over `DATABASE_URL`. Drop and recreate the scratch database after the drill.

## Audit and rate limits

- Audit rows are append-only and owner-readable at `/audit`.
- Rate-limit counters live in `rate_limit_counters`; expired windows are cleaned by the maintenance worker.
- `RATE_LIMIT_ENABLED=false` disables limiters for controlled load tests only.
- A `429` includes `Retry-After`; do not bypass limits in production to clear an incident.

## Sentry

- Set `SENTRY_DSN` for API errors and `VITE_SENTRY_DSN` for web errors.
- Source-map upload additionally needs `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT`.
- Cookies, auth headers, and request bodies are stripped before sending.
- No DSN means Sentry initialization is a no-op.

## Backup and restore

- Production: Neon PITR plus daily logical backup.
- Restore drill: restore into a scratch database, run `/ready`, verify a known owner can sign in, and run a read-only invoice query.
- Record RPO and RTO after the first production deploy.

## Incident notes

- Never paste secrets, session cookies, or real student data into tickets or logs.
- Capture request IDs from error responses.
- Prefer disabling a feature over exposing incorrect billing or private notes.
