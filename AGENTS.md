# TutorDesk agent guide

## Read first

- `docs/decisions.md` for current assumptions and unresolved decisions.
- `docs/architecture.md` for the intended production topology.
- `DESIGN.md` before changing any rendered interface.
- `docs/runbook.md` before changing deployment or operations.

## Contract

Before multi-step work, write the contract: goal, output, scope, never, done_when. If done_when cannot be observed from outside your own impression, stop and ask.

Keep durable state in files: done, current, decisions, dead ends, blocked. If it is not in a file, it did not happen.

Stop and escalate after the same error twice, when a budget is spent, or when a decision is not yours to make.

## Scope discipline

- M1–M5 are complete and M6 launch preparation is done. Do not deploy, create provider resources, or use live keys without explicit user approval and available credentials.
- Do the smallest change that satisfies the request, then stop.
- Report unrelated bugs and better ideas as a one-line offer, never as completed work.
- Do not delete or rewrite files outside the task.
- Ask before work that was not requested, even when it seems obviously useful.

## Product invariants

- Invite-only. No public sign-up.
- Parents are account holders. Students are records and do not log in in v1.
- Private tutor notes never appear in parent DTOs, emails, logs, analytics, or ICS feeds.
- Every tenant-owned query is scoped by workspace in the repository layer.
- Return 404 for cross-tenant resource IDs; do not confirm that another family’s record exists.
- Money is integer cents. Instants are UTC `timestamptz`; time zones are IANA strings.
- Never trust a client-supplied invoice total. Recompute it server-side.
- No card data touches the app. Use Stripe Checkout.
- No secrets in client bundles or logs.

## Visual identity

- Read `DESIGN.md`.
- Before changing a rendered interface, screenshot every view and state you will touch, including a narrow width.
- After the change, screenshot the same views and compare geometry, not impressions.
- Never claim a UI change looks right without an image that proves it.
- Preserve the existing brand. A different style is not a defect.

## Verification

- Run the smallest relevant check for the task.
- For code changes: `npm run typecheck`, targeted tests, and `npm run lint`.
- For migrations: run `npm run db:migrate` against a fresh database and verify a clean setup.
- For UI changes: run the app and capture before/after screenshots at desktop and ~390 px.
- For security-sensitive changes: add an integration test for cross-tenant access or role escalation.
- Do not merge with failing checks.

## Reader-facing writing

Keep references to the assistant conversation, chat, prompts, and AI-assisted creation out of reader-facing documentation, interfaces, and deliverables. Write for the intended reader.
