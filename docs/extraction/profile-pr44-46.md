# Profile repository extraction manifest: PRs #44-#46

Canonical destination: `Jokersochi/ai-realtor`.

Source repository: `Jokersochi/Jokersochi`.

This manifest records what is intentionally extracted, what is already superseded by the canonical repository, and what still requires a path-by-path residual audit before the profile-repository PRs can be closed.

## Source PRs

### PR #44 — RealtyAI MVP

Known source commits:

- `a71a1d3bec2b6876729a81848b513384f2d0dc64` — initial AI Realtor MVP.
- `7c2ca3c14dfc51acf6c8c2aba780279ca52fac06` — MVP hardening.
- `9b6de65731851a728a29d7b6428b81cbddfad468` — multi-agent production sprint.
- `0d2842b3f41075097ecfb6043aef79bb57a00432` — production API/RLS phase.

Policy: do not cherry-pick these commits and do not copy `apps/ai-realtor-mvp/` wholesale. The canonical repository has since evolved into `apps/web`, `packages/shared`, `packages/db`, canonical prompts, tests, auth, rate limiting, production hardening, and current n8n workflows.

Residual audit candidates from #44:

- `docs/agents/agent-1-security.md`
- `docs/agents/agent-2-reliability.md`
- `docs/agents/agent-3-observability.md`
- `docs/agents/agent-4-api-contracts.md`
- `docs/agents/agent-5-ops.md`
- `test-fixtures/ai-classification-cases.json`
- prompt text only where a semantic diff proves a useful rule is missing from canonical prompts/tests

Security-sensitive material from #44 — migrations/RLS/API routes — must not be imported without a schema/API diff, tests, and rollback implications.

#### Residual audit result

The five agent documents are sprint-status notes, not reusable product code. Their implemented items are already represented by the canonical architecture:

- security/RLS: owner-scoped production policies and hardening are present in `packages/db/migrations/0004_production_hardening.sql`, with auth routing tests in the current test suite;
- reliability: canonical inbound dedup/idempotency and production tables supersede the historical standalone idempotency-service note;
- observability/API envelopes: `apps/web/lib/http.ts` provides the current `request_id` success/error envelope and automation-secret contract;
- ops: the canonical `docs/ops/RUNBOOK.md` plus the PR #46 extraction supersede the old sprint checklist;
- classification fixtures: the scenarios are already represented by current classification docs/tests and should not be copied as a second fixture tree.

One #44 requirement remains valid but should be implemented from current code, not imported from the historical MVP: publish a canonical OpenAPI contract. This is tracked separately in `Jokersochi/ai-realtor#42`.

Disposition for the five `docs/agents/*` files and `test-fixtures/ai-classification-cases.json`: **superseded; do not copy**.

### PR #45 — production-readiness document

Source commit: `0187f225`.

Primary artifact: `docs/production-readiness.md`.

Disposition: treat as historical audit evidence, not as a canonical production-readiness document. It described the state of the profile-repository implementation and may contain findings already superseded by the current `ai-realtor` architecture. Extract individual still-valid checks only when they map to a current component and are not already covered by tests/runbooks.

### PR #46 — n8n reliability skeletons and runbook

Source commit: `bbcb04269018e7f07696ab161183ff62d3141911`.

Source artifacts include:

- `docs/n8n-runbook.md`
- `n8n/README.md`
- `n8n/workflows/inbound-lead-e2e.json`
- `n8n/workflows/reminders-15min.json`
- `n8n/workflows/daily-report-2000.json`

The canonical repository already has `inbound-lead.json`, `reminders.json`, `daily-report.json`, `viewing-scheduler.json`, and `post-viewing.json` using the real `AI_REALTOR_APP_URL` and `x-ai-realtor-secret` contract. Therefore the #46 workflow JSON is not imported wholesale.

Useful #46 delta:

- stalled execution triage;
- safe retry requirements;
- deduplication/idempotency checks before replay;
- mass-failure recovery order;
- post-recovery verification;
- the architectural idea of bounded `retry -> terminal failure -> alert/DLQ` handling.

Extracted in branch `extract/profile-pr46-n8n-reliability`:

- `docs/ops/RUNBOOK.md` — incident recovery, safe retry, replay and post-recovery checks;
- `docs/n8n/README.md` — canonical reliability policy and explicit rejection of placeholder legacy service endpoints.

Not imported from #46:

- placeholder `LEAD_API_BASE_URL`, `AUDIT_API_BASE_URL`, `ALERT_API_BASE_URL`, `DLQ_API_BASE_URL` architecture;
- duplicate reminders/daily-report workflow skeletons;
- `inbound-lead-e2e.json` as-is.

A dedicated DLQ must not be referenced by production workflows until storage ownership, retention, deduplication key, replay authorization, alerting, and tests are implemented in the canonical repository.

## Cleanup gate

Do not delete source branches/history or close PR #44/#45/#46 as extracted until all of the following are true:

1. The #46 reliability extraction PR is reviewed and merged or explicitly rejected with rationale.
2. The #44 residual docs/fixtures/prompts audit is complete.
3. Any selected #44 regression rules are represented by canonical tests/docs rather than an obsolete directory copy.
4. #45 is classified as either fully superseded or has remaining checks extracted individually.
5. Canonical typecheck/lint/build/tests are green for any code-bearing extraction.
6. The destination commit/PR is linked from the profile-repository cleanup issue.

After these gates, close profile PRs as `superseded/extracted`; do not merge them into `Jokersochi/Jokersochi`.
