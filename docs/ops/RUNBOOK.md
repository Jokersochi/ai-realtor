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
