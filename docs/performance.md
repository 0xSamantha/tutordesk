# Performance smoke test

## Setup

The load seed creates one owner, one student, and 10,000 lessons in a dedicated workspace.

```bash
npm run load:seed
```

The script prints the owner email, password, workspace slug, and workspace ID. Defaults:

- Email: `load@tutordesk.local`
- Password: `load-password-123`
- Lessons: 10,000

## Run

Start the API with rate limiting disabled for the synthetic load run:

```bash
RATE_LIMIT_ENABLED=false npm run dev -w @tutordesk/api
```

Then, in another terminal:

```bash
npm run load:smoke
```

The smoke test signs in, keeps the session cookie, and runs autocannon against:

- `GET /api/v1/lessons` for a 31-day range
- `GET /api/v1/students?limit=50`
- `GET /api/v1/invoices`

Each scenario runs for 10 seconds with 10 connections. The script fails if p97.5 exceeds 300 ms or any non-2xx responses occur.

## Recorded local run

Environment: local macOS, Docker PostgreSQL 16, single API process, Node 22+.

| Endpoint               | Average |   p97.5 | Throughput |
| ---------------------- | ------: | ------: | ---------: |
| Lessons (31-day range) | 23.3 ms | 35.0 ms |  420 req/s |
| Students               | 10.4 ms | 14.0 ms |  921 req/s |
| Invoices               | 10.0 ms | 14.0 ms |  949 req/s |

No non-2xx responses were observed. Rate limiting was disabled for the load run; production limits intentionally cap abusive traffic.

## Limits

- This is a local single-instance measurement, not a production benchmark.
- It uses one seeded workspace and one tutor.
- It measures read paths only.
- Reminder workers, Stripe webhooks, and email delivery are not part of the load scenario.
- Re-run after schema or query changes that affect lesson, student, or invoice reads.
