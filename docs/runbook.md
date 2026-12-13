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

Migration `0000` creates the schema and scheduling constraints. Migration `0001` adds the one-primary-guardian index.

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

## Backup and restore

- Production: Neon PITR plus daily logical backup.
- Restore drill: restore into a scratch database, run `/ready`, verify a known owner can sign in, and run a read-only invoice query.
- Record RPO and RTO after the first production deploy.

## Incident notes

- Never paste secrets, session cookies, or real student data into tickets or logs.
- Capture request IDs from error responses.
- Prefer disabling a feature over exposing incorrect billing or private notes.
