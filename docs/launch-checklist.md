# Launch checklist

## Accounts and infrastructure

### Free demo path: Render + Neon

- [ ] Push this repository to GitHub.
- [ ] Create a Neon Free PostgreSQL 16 project and copy pooled + direct connection strings.
- [ ] Open Render → **New → Blueprint** and select the repository. Render reads `render.yaml`.
- [ ] Add the secret environment variables in Render.
- [ ] Deploy. The Docker command runs migrations before starting the API.
- [ ] Use the `https://<service>.onrender.com` URL for `BETTER_AUTH_URL`, `WEB_ORIGIN`, and `APP_BASE_URL`.
- [ ] Expect the free service to sleep after 15 idle minutes; reminders pause while asleep.

### Paid always-on path: Fly + Neon

- [ ] `fly auth login`
- [ ] Create Neon PostgreSQL 16 project and copy pooled + direct connection strings.
- [ ] Create Resend account, verify sender domain, set SPF/DKIM/DMARC.
- [ ] Create Stripe account and enable test or live mode.
- [ ] Create Sentry project for API and web.
- [ ] Confirm `fly.toml` app name and `lax` region.

## Secrets

Set production secrets with `fly secrets set`:

```bash
fly secrets set \
  DATABASE_URL='postgres://...pooler...' \
  DIRECT_DATABASE_URL='postgres://...direct...' \
  BETTER_AUTH_SECRET='...' \
  BETTER_AUTH_URL='https://app.example.com' \
  WEB_ORIGIN='https://app.example.com' \
  APP_BASE_URL='https://app.example.com' \
  RESEND_API_KEY='...' \
  EMAIL_FROM='TutorDesk <notifications@example.com>' \
  STRIPE_SECRET_KEY='...' \
  STRIPE_WEBHOOK_SECRET='...' \
  SENTRY_DSN='...' \
  SENTRY_ENVIRONMENT='production' \
  SENTRY_RELEASE='...' \
  CALENDAR_TOKEN_SECRET='...'
```

Never put secrets in `fly.toml`, GitHub workflow files, or the frontend.

## Deploy

```bash
./scripts/deploy.sh
```

The release command runs the bundled migration script. Then:

```bash
BASE_URL='https://app.example.com' ./scripts/smoke-prod.sh
```

## External services

- [ ] Stripe webhook: `https://app.example.com/webhooks/stripe`
- [ ] Subscribe to `checkout.session.completed`, `payment_intent.succeeded`, `charge.refunded`.
- [ ] Resend domain verified and `EMAIL_FROM` matches it.
- [ ] Sentry API/web DSNs configured and a test error is captured.
- [ ] Uptime monitor checks `/health` and `/ready`.
- [ ] Neon PITR enabled; daily logical backup scheduled.
- [ ] Restore drill repeated against production backup.

## DNS and TLS

- [ ] Point the custom domain at Fly.
- [ ] Confirm HTTPS, HSTS, and secure cookies.
- [ ] Verify `BETTER_AUTH_URL`, `WEB_ORIGIN`, and `APP_BASE_URL` all use the custom domain.

## Demo workspace

```bash
DEMO_OWNER_EMAIL='demo-owner@example.com' \
DEMO_OWNER_PASSWORD='...' \
DEMO_PARENT_EMAIL='demo-parent@example.com' \
DEMO_PARENT_PASSWORD='...' \
npm run demo:seed
```

- [ ] Demo owner sees students, calendar, notes, invoices.
- [ ] Demo parent sees shared history and invoices.
- [ ] Demo workspace contains synthetic data only.
- [ ] Rotate or disable demo credentials after portfolio review.

## Final review

- [ ] README accurate.
- [ ] Privacy policy and terms published.
- [ ] Case study and screenshots current.
- [ ] `npm run format:check`, lint, typecheck, tests, build, Docker build pass.
- [ ] Load smoke and accessibility scans pass.
- [ ] Backup/restore drill documented.
