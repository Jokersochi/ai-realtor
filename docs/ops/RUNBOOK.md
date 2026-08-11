# AI Realtor ops runbook

This runbook covers n8n/app operations for Day0-Day2 rollout. It assumes the web app is deployed, Supabase migrations are applied, and n8n workflows are imported but inactive.

## Day0: preflight and staging

1. Deploy staging app with staging Supabase and app secrets.
2. Verify required secrets exist in the app runtime:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_DB_URL`
   - `SUPABASE_OWNER_USER_ID`
   - `APP_ORIGIN`
   - `OPENAI_API_KEY`
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_OWNER_CHAT_ID`
   - `N8N_BASE_URL`
   - `N8N_WEBHOOK_SECRET`
   - `ALLOW_UNAUTH_WEBHOOKS=false`
   - `RATE_LIMIT_BACKEND=supabase`
3. Import `n8n/workflows/*.json` into staging n8n.
4. Configure n8n variables:
   - `AI_REALTOR_APP_URL`
   - `AI_REALTOR_PROPERTY_ID`
5. Configure HTTP Header Auth credential `AI Realtor API Secret` with header `x-ai-realtor-secret`.
6. Run JSON/API smoke tests:
   - `GET /api/health` and verify `supabase=ok`, `seed=ok`, `n8n=configured`
   - `GET /api/dashboard`
   - `POST /api/leads/inbound`
   - `GET /api/viewings?property_id=<PROPERTY_ID>&suggest=1`
   - `POST /api/owner/daily-summary`
7. Run each n8n workflow manually with staging data and inspect executions.

## Day1: controlled activation

1. Activate `daily-report.json` first; confirm owner receives the daily summary.
2. Activate `inbound-lead.json` for one controlled provider source.
3. Watch app logs and Supabase writes for duplicate leads, validation errors, and owner escalations.
4. Activate `viewing-scheduler.json` after one lead with a phone can create a valid viewing.
5. Activate `reminders.json` and `post-viewing.json` only after test viewings confirm timing behavior.
6. Keep a rollback path: deactivate n8n workflows first, then rotate `N8N_WEBHOOK_SECRET` if the webhook is exposed.

## Day2: production hardening

1. Promote the same workflow JSON to prod n8n; select prod credentials and prod variables.
2. Confirm staging and prod secrets differ.
3. Review n8n execution history for retries, partial failures, and duplicate reminder actions.
4. Verify Supabase backups and restore access.
5. Rotate the n8n/app shared secret once after the first successful production day.
6. Document current workflow versions and credential owners.

## Monitoring checklist

- n8n failed executions and retry queue.
- App API 4xx/5xx rate for `/api/leads/inbound`, `/api/viewings`, `/api/ai/reply`, `/api/owner/daily-summary`.
- Supabase connection errors, storage growth, and slow queries.
- Owner daily summary received every day.
- Hot lead escalation delivery status.
- Reminder and post-viewing workflow executions do not duplicate messages for the same viewing.
- Manual confirmation required after two no-shows is visible to the operator.

## Incident recovery for stalled or failed n8n executions

Treat an execution as suspicious when it remains `running` materially longer than that workflow's normal SLA, no new node logs appear, or queue-mode work accumulates without workers consuming it. For inbound-lead processing, use 10 minutes as a conservative investigation threshold rather than an automatic retry trigger.

### Fast triage

1. Open **Executions** and record the workflow name, execution ID, start time, and last successful node.
2. Check the app health endpoint and the specific API dependency used by the failed node before touching the execution.
3. Check n8n database/worker health when queue mode is enabled.
4. Check for credential, rate-limit, network, or downstream provider errors.
5. Preserve the original payload and its business idempotency keys before retrying.

### Safe retry policy

1. Prefer **Retry from failed node** when the failed path is known and prior side effects are understood.
2. Before any full replay, verify that the operation is idempotent or has a stable deduplication key such as lead ID, external message ID, viewing ID, or report date.
3. For `POST /api/leads/inbound`, preserve the original external identifiers/idempotency context instead of generating a new synthetic event identity.
4. Do not bulk-retry while the downstream dependency is still unhealthy.
5. After retry, verify both the API result and the resulting Supabase/audit state so a successful HTTP response is not mistaken for complete recovery.

### Multiple stalled executions

1. Temporarily deactivate only the affected workflow.
2. Fix the underlying dependency or credential problem.
3. Restart the n8n worker/main process only when worker/process health is actually implicated; do not use process restart as the first diagnostic action.
4. Reactivate the workflow after a manual staging or controlled production smoke test succeeds.
5. Reprocess missed business events only from a reviewed source list and in small batches.

### DLQ and replay status

The historical profile-repository workflow prototypes used a `retry -> alert -> DLQ` pattern. The canonical `ai-realtor` repository does **not** currently define a dedicated DLQ API/backend contract, so operators must not assume a durable DLQ exists.

Until a canonical DLQ is implemented:

- preserve failed execution IDs and source payload identifiers in the incident record;
- use n8n execution history plus application/Supabase state to build the replay list;
- deduplicate the replay list before execution;
- replay in small batches and verify side effects after each batch;
- never add placeholder `ALERT_API_BASE_URL`, `AUDIT_API_BASE_URL`, or `DLQ_API_BASE_URL` credentials to production merely to mirror an old skeleton.

A future DLQ implementation must define storage ownership, retention, deduplication key, replay authorization, alerting behavior, and tests before workflow JSON depends on it.

### Post-recovery verification

- Inbound lead: provider webhook reaches the canonical `/api/leads/inbound` path, the lead/message state is persisted once, and owner escalation behavior is correct.
- Reminders: 15-minute schedule resumes without duplicate reminder/cancel actions for the same viewing.
- Daily report: the 20:00 schedule reaches `/api/dashboard` and `/api/owner/daily-summary` once for the expected reporting window.
- Viewings/post-viewing: status transitions and follow-ups remain consistent after replay.
- Monitoring: no continuing spike in n8n failures or app 4xx/5xx responses.

### Incident escalation record

Escalate when repeated controlled retries fail, degradation exceeds 30 minutes, or loss/duplication of business events is confirmed. Record at minimum: incident window in UTC, affected workflow(s), affected execution count, representative execution IDs, relevant request/business IDs, last known-good deployment/workflow version, and links to logs or dashboards.

## Backup checklist

- Supabase automated backups enabled; PITR enabled for production where available.
- Manual backup before migrations touching `leads`, `lead_messages`, `viewings`, or `audit_logs`.
- Export n8n workflows after production changes.
- Store n8n credential recovery process outside the workflow JSON; never commit real credential values.
- Keep rollback workflow exports for the last known-good production version.

## Secrets checklist

- `N8N_WEBHOOK_SECRET` is unique per environment and sent by n8n as `x-ai-realtor-secret`.
- `ALLOW_UNAUTH_WEBHOOKS` is never enabled outside local manual testing.
- `SUPABASE_OWNER_USER_ID` matches the production owner `auth.users.id`; no other owner account is accepted by the app.
- Supabase service role key is only in server runtime and never exposed to browser code.
- OpenAI and provider tokens are scoped to the environment.
- Former operators lose access to n8n, Supabase, deployment dashboard, and provider bots.
- Rotate secrets after incidents, operator offboarding, or webhook URL exposure.
- Do not paste secrets into n8n Code nodes, workflow notes, README files, tickets, or screenshots.
