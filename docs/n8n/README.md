# n8n workflows for AI Realtor v1

Файлы в `n8n/workflows/*.json` — importable workflow JSON для n8n. Они не содержат рабочих секретов: URL приложения и credentials задаются в n8n отдельно для staging и prod.

## Canonical API contract

Единственный контракт маршрутов, авторизации, тел запросов, ответов и кодов ошибок:

- [`docs/api/openapi.yaml`](../api/openapi.yaml)

Все JSON-ответы API обёрнуты стандартно:

- успех: `{ "data": ..., "request_id": "uuid" }`;
- ошибка: `{ "error": "code", "message": "...", "details": ..., "request_id": "uuid" }`.

Поэтому n8n должен читать данные только из `$json.data`: например,
`$json.data.leads`, `$json.data.viewings`, `$json.data.metrics`,
`$json.data.viewing` и `$json.data.reply`. Любое изменение маршрута,
метода или auth-режима должно сначала попасть в OpenAPI и пройти CI-проверку
`route.ts ↔ paths/methods/auth`.

## Workflows

- `inbound-lead.json`: provider webhook -> normalize payload -> `POST /api/leads/inbound` -> response to provider.
- `viewing-scheduler.json`: webhook with `lead_id` -> `GET /api/leads` -> phone gate -> suggest slots through `GET /api/viewings?property_id=...&suggest=1` or create viewing through `POST /api/viewings`.
- `reminders.json`: cron every 15 minutes -> `GET /api/viewings` -> generate 2h/30m reminders through `POST /api/ai/reply` -> cancel overdue unconfirmed viewings through `PATCH /api/viewings/{id}/cancel`.
- `post-viewing.json`: cron every 15 minutes -> `GET /api/viewings` -> mark completed/no-show through `PATCH /api/viewings/{id}/complete` -> generate follow-up through `POST /api/ai/reply`.
- `daily-report.json`: daily 20:00 -> `GET /api/dashboard` -> `POST /api/owner/daily-summary`.

All HTTP Request nodes use an HTTP Header Auth credential that sends:

```text
x-ai-realtor-secret: <environment-specific N8N_WEBHOOK_SECRET>
```

## Required n8n setup

1. Create separate n8n projects or at least separate workflow copies for staging and prod.
2. In each environment, create an HTTP Header Auth credential:
   - Name: `AI Realtor API Secret`
   - Header name: `x-ai-realtor-secret`
   - Header value: the matching app-side `N8N_WEBHOOK_SECRET`
3. In each workflow import, replace credential reference `TODO_N8N_HTTP_HEADER_AUTH_CREDENTIAL_ID` with the credential selected by n8n.
4. Add n8n variables:
   - `AI_REALTOR_APP_URL` — app origin without trailing slash, for example staging or production URL.
   - `AI_REALTOR_PROPERTY_ID` — property UUID used by scheduled workflows.
5. Keep workflows inactive after import. Run manual tests in this order:
   - `daily-report.json` against staging.
   - `inbound-lead.json` with a synthetic provider payload.
   - `viewing-scheduler.json` with a known `lead_id`.
   - `reminders.json` and `post-viewing.json` with staging test data.
6. Activate schedules only after app logs, Supabase writes, and owner notifications look correct.

## Reliability policy

The canonical workflows use the real AI Realtor API contract. Historical skeleton workflows from the profile repository used separate `LEAD_API_BASE_URL`, `AUDIT_API_BASE_URL`, `ALERT_API_BASE_URL`, and `DLQ_API_BASE_URL` services with a generic `retry -> alert -> DLQ` branch. Do not import those skeletons or add placeholder production credentials for services that the canonical app does not implement.

When adding retry behavior to a canonical workflow:

1. Preserve the existing `AI_REALTOR_APP_URL` + `x-ai-realtor-secret` contract.
2. Retry only operations whose idempotency/deduplication behavior is understood.
3. Preserve source identifiers such as external message ID, lead ID, viewing ID, or report date across retries.
4. Prefer a bounded retry path with explicit terminal failure handling; never create an unbounded workflow loop.
5. Verify application/Supabase state after replay, not only the n8n execution status.
6. Add a dedicated DLQ only after its storage, retention, deduplication, replay authorization, and alert contract are implemented and tested in this repository.

Incident triage, safe retry, replay, and post-recovery checks are documented in `docs/ops/RUNBOOK.md`.

## Staging and prod separation

- Use different app deployments, Supabase projects, n8n credentials, and n8n variables.
- Never point staging workflows at production `AI_REALTOR_APP_URL` or production `N8N_WEBHOOK_SECRET`.
- Import workflow JSON into staging first, then promote by importing the same JSON into prod and selecting prod credentials.
- Use a separate provider webhook URL for staging if Telegram/WhatsApp test integrations exist.
- Keep prod workflows inactive during deploys that change API routes; re-enable after smoke tests pass.

## Provider scope

n8n is the orchestration layer for webhook intake, scheduling, reminders, and owner reports. It does not do browser automation, marketplace autopublishing, anti-ban flows, or multi-account posting. Outbound customer delivery must go through approved app/provider adapters; the current workflow JSON only calls the app API.

## Import validation

Before importing after edits:

```powershell
Get-ChildItem n8n\workflows\*.json | ForEach-Object {
  Get-Content -Raw $_.FullName | ConvertFrom-Json | Out-Null
  "OK $($_.Name)"
}
```

Operational runbook and checklists: `docs/ops/RUNBOOK.md`.
