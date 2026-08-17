# n8n reliability staging evidence — issue #35

Do not mark this document complete from local/unit tests. Fill it only with evidence from the isolated staging app, staging Supabase, staging n8n project, and staging Telegram test chat.

## Environment identity

- Date/time UTC:
- Tester/operator:
- App deployment/version:
- Git commit:
- Supabase project reference:
- Applied migration: `0008_n8n_reliability.sql` [ ]
- n8n project/workspace:
- Workflow export commit/version:
- Telegram test chat confirmed non-production [ ]
- `N8N_WEBHOOK_SECRET` differs from production [ ]
- `DLQ_ENCRYPTION_KEY` differs from production [ ]
- No staging URL/variable points to production [ ]

## CI gate

- OpenAPI lint: [ ] pass
- API route/auth drift: [ ] pass
- Migration runner: [ ] pass
- Typecheck: [ ] pass
- Lint: [ ] pass
- Build: [ ] pass
- Unit/integration tests: [ ] pass
- n8n JSON reliability tests: [ ] pass
- CI run URL:

## Preflight health

- `GET /api/health` Supabase: [ ] ok
- Seed/property: [ ] ok
- n8n configuration: [ ] configured
- Telegram configuration: [ ] configured
- Workflows imported inactive: [ ]

## Fault injection

### 400 validation

- Workflow/execution ID:
- Correlation ID:
- App attempt count: expected `1`, actual:
- DLQ ID:
- DLQ row count for dedupe key: expected `1`, actual:
- Telegram alerts: expected `1`, actual:
- Business side effects: expected `0`, actual:
- PII/redaction checked: [ ]
- Result: [ ] pass

### 403 authentication

- Workflow/execution ID:
- Correlation ID:
- App attempt count: expected `1`, actual:
- DLQ ID:
- Telegram alerts: expected `1`, actual:
- Business side effects: expected `0`, actual:
- Result: [ ] pass

### 429 with recovery

- Workflow/execution ID:
- Correlation ID:
- Returned `Retry-After`:
- Observed retry delay:
- Total attempts: expected `<=3`, actual:
- DLQ rows: expected `0`, actual:
- Business side-effect count: expected `1`, actual:
- Result: [ ] pass

### Transient 500/503 with recovery

- Injected status sequence:
- Total attempts:
- DLQ rows: expected `0`, actual:
- Business side-effect count: expected `1`, actual:
- Result: [ ] pass

### Persistent 5xx

- Workflow/execution ID:
- Correlation ID:
- Attempts: expected `3`, actual:
- DLQ ID:
- DLQ rows: expected `1`, actual:
- Telegram alerts: expected `1`, actual:
- Execution status: expected `failed`, actual:
- Result: [ ] pass

### Network timeout

- Workflow/execution ID:
- Correlation ID:
- Attempts: expected `3`, actual:
- DLQ rows: expected `1`, actual:
- Telegram alerts: expected `1`, actual:
- Execution status: expected `failed`, actual:
- Result: [ ] pass

### Commit succeeded, response lost

- Operation/idempotency key:
- First committed business row/message/viewing ID:
- Retry returned cached result: [ ]
- Duplicate business rows: expected `0`, actual:
- Duplicate provider sends: expected `0`, actual:
- Result: [ ] pass

### Manual replay lifecycle

- DLQ ID:
- Dry-run output contains no payload/PII: [ ]
- First replay `pending -> replaying -> resolved`: [ ]
- `replay_count` after first replay:
- Audit events present: [ ]
- Second replay blocked/no-op: [ ]
- Duplicate side effects: expected `0`, actual:
- Result: [ ] pass

### Retention

- Expired test DLQ row ID:
- Fresh test DLQ row ID:
- Cleanup invocation evidence:
- Expired row deleted: [ ]
- Fresh row retained: [ ]
- Result: [ ] pass

## PII audit

Search staging artifacts for the synthetic test client's name, phone, message text, and test token/secret markers.

- Telegram alert: [ ] absent
- Plaintext `automation_dead_letters` columns: [ ] absent
- App logs: [ ] absent
- n8n notes/execution annotations: [ ] absent
- Encrypted replay payload can be decrypted only through authorized replay tooling: [ ]

## Workflow business assertions

### Inbound

- Lead rows: expected `1`, actual:
- Inbound event/message rows: expected `1`, actual:
- Generated replies: expected `1`, actual:
- Owner escalations: expected `<=1`, actual:
- Result: [ ] pass

### Viewing scheduler

- Rows for `lead_id + scheduled_at`: expected `1`, actual:
- Result: [ ] pass

### Reminders

- `reminder_2h`: expected `<=1` per viewing/window, actual:
- `reminder_30m`: expected `<=1` per viewing/window, actual:
- cancellation action: expected `<=1`, actual:
- Result: [ ] pass

### Post-viewing

- Terminal status transitions: expected `1`, actual:
- No-show increment: expected `<=1`, actual:
- Follow-ups: expected `<=1`, actual:
- Result: [ ] pass

### Daily report

- Telegram summary for property/report date: expected `1`, actual:
- Result: [ ] pass

## Sign-off

- All required rows above complete: [ ]
- CI green: [ ]
- No unresolved PII finding: [ ]
- No duplicate business side effect: [ ]
- No production system used during staging validation: [ ]
- Approved for controlled production promotion: [ ]

Production activation order after approval only:

1. `daily-report.json`
2. `inbound-lead.json`
3. `viewing-scheduler.json`
4. `reminders.json`
5. `post-viewing.json`
