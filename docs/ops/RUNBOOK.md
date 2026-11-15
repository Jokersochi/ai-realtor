# AI Realtor ops runbook

This runbook covers n8n/app operations for Day0-Day2 rollout. It assumes the web app is deployed, Supabase migrations are applied, and n8n workflows are imported but inactive.

## Day0: preflight and staging

1. Deploy staging app with staging Supabase and app secrets.
2. Verify required secrets exist in the app runtime: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `SUPABASE_OWNER_USER_ID`, `APP_ORIGIN`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `AI_DAILY_BUDGET_USD`, `AI_MONTHLY_BUDGET_USD`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_OWNER_CHAT_ID`, `N8N_BASE_URL`, `N8N_WEBHOOK_SECRET`, `ALLOW_UNAUTH_WEBHOOKS=false`, `RATE_LIMIT_BACKEND=supabase`.
3. Import `n8n/workflows/*.json` into staging n8n.
4. Configure n8n variables `AI_REALTOR_APP_URL` and `AI_REALTOR_PROPERTY_ID`.
5. Configure HTTP Header Auth credential `AI Realtor API Secret` with header `x-ai-realtor-secret`.
6. Smoke-test `GET /api/health`, `GET /api/dashboard`, `POST /api/leads/inbound`, viewing suggestion, and `POST /api/owner/daily-summary`.
7. Run each n8n workflow manually with staging data and inspect executions.

## Day1: controlled activation

Activate one workflow at a time: daily report, inbound lead, viewing scheduler, reminders, post-viewing. After every activation verify the expected Supabase side effect and delivery and check that no duplicate business action occurred. Roll back first by deactivating the affected workflow; rotate `N8N_WEBHOOK_SECRET` only if exposure is suspected.

## Day2: production hardening

Promote the exact reviewed workflow JSON, confirm staging/production isolation, verify backup availability, record workflow/deployment versions and credential owners, and keep production schedules inactive until every pilot gate below has evidence.

## Pilot SLO-lite

These are pilot guardrails, not contractual customer SLAs.

| Signal | Warning / incident threshold | Required action |
|---|---|---|
| `/api/health` | 2 consecutive failed probes or unavailable for 5 minutes | page pilot operator; stop activation of additional workflows |
| critical API 5xx | >5% over 15 minutes | investigate dependency/app; pause affected workflow if sustained |
| critical API latency | p95 >5 seconds over 15 minutes | warning; investigate before enabling more traffic |
| n8n terminal failures | repeated controlled retries fail | pause affected workflow and open incident |
| duplicate/lost business side effect | any confirmed occurrence | SEV-1; stop affected production automation |
| owner alert delivery | alert test or real incident alert not delivered | pilot blocker until routing is restored |

Critical APIs are `/api/leads/inbound`, `/api/viewings`, `/api/ai/reply`, and `/api/owner/daily-summary`.

The primary pilot alert sink is the designated owner/operator Telegram channel. Before GO, generate one controlled staging alert and preserve redacted delivery evidence. Do not create a second alert path when the canonical n8n reliability implementation provides the same function.

## Incident process

- **SEV-1:** data loss, duplicate irreversible business action, critical API unavailable for >=5 minutes, or automation cannot be operated safely. Stop the affected production workflow immediately.
- **SEV-2:** significant degradation with a safe fallback or manual path. Pause expansion and recover before resuming normal automation.
- **SEV-3:** isolated non-critical failure with no material business impact. Track and repair without stopping unrelated workflows.

The Incident Commander is the designated pilot operator on duty. The primary communication path is the owner/operator Telegram channel; GitHub issue/PR holds durable redacted technical evidence and follow-up actions. Never place client PII, payload bodies, or secrets in either channel.

### Fast triage and recovery

Record workflow/execution IDs, start time, last successful node, deployment/workflow version and relevant correlation/business IDs. Check `/api/health` and the failing dependency before retrying. Prefer retry from the failed node. Full replay requires an idempotency/deduplication key. Do not bulk retry while a dependency is unhealthy. After recovery verify API result plus Supabase/audit state.

Escalate repeated controlled retry failures, degradation exceeding 30 minutes, and every confirmed loss/duplication event. After SEV-1/2, record a short postmortem: impact, UTC timeline, detection, root cause, recovery, corrective actions, owner and due date.

## Backup and restore drill

Production must have Supabase automated backups/PITR where available, a manual backup before migrations touching core business tables, exported n8n workflow versions after approved changes, and a last-known-good rollback export.

A pilot GO requires one successful isolated staging restore drill:

1. Select a known backup/PITR point; never restore over production.
2. Restore into an isolated staging/temporary project with production outbound integrations disabled.
3. Record backup timestamp, restore start/end timestamps and observed RTO.
4. Verify row counts and representative relationships for `properties`, `leads`, `lead_messages`, `viewings`, and `audit_logs`.
5. Verify key foreign-key/business invariants and confirm no unexpected duplicate business rows.
6. Run `/api/health`, one controlled inbound-lead smoke test and one viewing smoke test against the restored environment.
7. Save redacted evidence and remove the temporary environment/data according to the approved retention policy.

Restore evidence must include source recovery point, target environment identifier, observed RTO, validation results, smoke-test results and operator/date. Backup existence without this drill is not restore evidence.

## Dependency and secret security

CI must block on `npm audit --omit=dev --audit-level=high`. High/critical vulnerabilities on a production dependency path are pilot blockers until fixed or removed. Dev-only findings may be accepted only with a documented owner, rationale and expiry date. Dependabot checks npm dependencies weekly.

Secret ownership for the pilot:

| Secret class | Owner | Rotation trigger |
|---|---|---|
| Supabase service/database credentials | pilot infrastructure operator | exposure, operator offboarding, security incident, provider-required rotation |
| `N8N_WEBHOOK_SECRET` | automation operator | exposure, operator offboarding, webhook compromise |
| OpenAI/provider tokens | pilot infrastructure operator | exposure, offboarding, provider incident/rotation |
| Telegram bot token | pilot operator | exposure, bot/admin compromise |

Secrets are stored only in the approved deployment/provider secret store. They must not appear in workflow JSON, source, README, tickets, logs or screenshots. `ALLOW_UNAUTH_WEBHOOKS` must never be enabled in staging/production.

## Cost guardrail gate

The pilot implementation accounts paid AI calls per owner from persisted `ai_generations` usage. Supported priced models are explicitly allowlisted; an unknown model fails closed to the rule-based fallback until its current price is added. Daily and monthly owner budgets come from `AI_DAILY_BUDGET_USD` and `AI_MONTHLY_BUDGET_USD` (defaults `$1` and `$20`). Budget state warns at 80% and blocks new paid calls at 100%; API/business flows continue on the safe rules fallback.

All current paid paths are covered: inbound classification and reply, direct classify, direct reply, and agent personality generation. Owner daily reporting includes AI call count, token usage, estimated daily/monthly cost and budget state. A generation is persisted as `started` before the provider call; while any owner generation remains incomplete, new paid calls for that owner fail closed so an accounting write failure cannot silently reopen spend.

For this single-owner pilot, separate per-endpoint/model sub-budgets are **not required**: the aggregate owner hard cap is the spend-control boundary, while every generation persists its endpoint and model for attribution. Per-endpoint/model quotas become required before multi-tenant or materially higher-volume rollout. A controlled staging test must still prove the 80% warning and 100% rule-fallback stop before GO.

## Pilot readiness evidence checklist

A GO decision requires all of the following on the exact candidate revision:

- green CI including the production dependency audit;
- zero unaccepted high/critical production dependency vulnerabilities;
- controlled SLO alert delivered to the pilot alert sink;
- successful isolated restore drill with observed RTO and data/smoke validation;
- named incident commander/operator and working communication path;
- controlled staging evidence for the AI 80% warning and 100% safe stop;
- production schedules remain inactive until the evidence is attached to the pilot-readiness issue.

Any missing item is NO-GO. Closing documentation alone does not activate production schedules.
