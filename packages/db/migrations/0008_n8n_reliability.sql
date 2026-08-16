-- Production-safe n8n reliability primitives.
-- Retry is intentionally not enabled by this migration. These tables and
-- constraints are prerequisites for durable idempotency, DLQ handling and replay.

do $$
begin
  create type public.dead_letter_status as enum ('pending', 'replaying', 'resolved', 'discarded');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.automation_idempotency_status as enum ('processing', 'completed', 'failed');
exception when duplicate_object then null;
end $$;

create table if not exists public.automation_dead_letters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  environment text not null,
  workflow_id text not null,
  workflow_name text not null,
  execution_id text not null,
  failed_node text not null,
  operation text not null,
  correlation_id text not null,
  app_request_id uuid,
  idempotency_key text,
  failure_class text not null,
  http_status integer,
  error_code text,
  error_message_redacted text,
  attempt_count integer not null default 1 check (attempt_count > 0),
  payload_sha256 text not null,
  replay_payload_encrypted jsonb not null,
  dedupe_key text not null,
  status public.dead_letter_status not null default 'pending',
  replay_count integer not null default 0 check (replay_count >= 0),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_replay_at timestamptz,
  resolved_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint automation_dead_letters_correlation_length check (length(correlation_id) between 1 and 128),
  constraint automation_dead_letters_dedupe_key_length check (length(dedupe_key) between 1 and 256),
  constraint automation_dead_letters_payload_sha256_format check (payload_sha256 ~ '^[a-f0-9]{64}$')
);

create unique index if not exists idx_automation_dead_letters_dedupe_key
  on public.automation_dead_letters(dedupe_key);
create index if not exists idx_automation_dead_letters_owner_status
  on public.automation_dead_letters(owner_id, status, created_at desc);
create index if not exists idx_automation_dead_letters_correlation
  on public.automation_dead_letters(correlation_id, created_at desc);
create index if not exists idx_automation_dead_letters_expires_at
  on public.automation_dead_letters(expires_at);

create table if not exists public.automation_idempotency_keys (
  key text primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  operation text not null,
  request_hash text not null,
  status public.automation_idempotency_status not null default 'processing',
  response_json jsonb,
  response_status integer,
  error_code text,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint automation_idempotency_key_length check (length(key) between 1 and 512),
  constraint automation_idempotency_request_hash_format check (request_hash ~ '^[a-f0-9]{64}$'),
  constraint automation_idempotency_response_status_range check (response_status is null or response_status between 100 and 599)
);

create index if not exists idx_automation_idempotency_keys_owner
  on public.automation_idempotency_keys(owner_id, created_at desc);
create index if not exists idx_automation_idempotency_keys_status_expires
  on public.automation_idempotency_keys(status, expires_at);

alter table public.lead_messages
  add column if not exists idempotency_key text;
alter table public.outbound_messages
  add column if not exists idempotency_key text;

-- PostgreSQL UNIQUE indexes allow multiple NULL values. Keeping these indexes
-- non-partial lets PostgREST/Supabase use ON CONFLICT(idempotency_key) safely.
create unique index if not exists idx_lead_messages_idempotency_key_unique
  on public.lead_messages(idempotency_key);
create unique index if not exists idx_outbound_messages_idempotency_key_unique
  on public.outbound_messages(idempotency_key);

-- Do not silently destroy or merge existing business records. If a deployment
-- already contains duplicate viewing business keys, stop and require an explicit
-- reconciliation before adding the uniqueness guard.
do $$
begin
  if exists (
    select 1
      from public.viewings
     group by lead_id, scheduled_at
    having count(*) > 1
  ) then
    raise exception 'Cannot add viewing idempotency index: duplicate lead_id + scheduled_at rows exist';
  end if;
end $$;

create unique index if not exists idx_viewings_lead_scheduled_unique
  on public.viewings(lead_id, scheduled_at);

create or replace function public.cleanup_automation_reliability_rows()
returns table(dead_letters_deleted bigint, idempotency_keys_deleted bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_dead_letters bigint := 0;
  deleted_idempotency_keys bigint := 0;
begin
  delete from public.automation_dead_letters
   where expires_at < now();
  get diagnostics deleted_dead_letters = row_count;

  delete from public.automation_idempotency_keys
   where expires_at < now();
  get diagnostics deleted_idempotency_keys = row_count;

  dead_letters_deleted := deleted_dead_letters;
  idempotency_keys_deleted := deleted_idempotency_keys;
  return next;
end $$;

revoke all on function public.cleanup_automation_reliability_rows() from public;
revoke all on function public.cleanup_automation_reliability_rows() from anon;
revoke all on function public.cleanup_automation_reliability_rows() from authenticated;
grant execute on function public.cleanup_automation_reliability_rows() to service_role;

drop trigger if exists tg_automation_dead_letters_touch_updated_at on public.automation_dead_letters;
create trigger tg_automation_dead_letters_touch_updated_at
  before update on public.automation_dead_letters
  for each row execute function public.touch_updated_at();

drop trigger if exists tg_automation_idempotency_keys_touch_updated_at on public.automation_idempotency_keys;
create trigger tg_automation_idempotency_keys_touch_updated_at
  before update on public.automation_idempotency_keys
  for each row execute function public.touch_updated_at();

alter table public.automation_dead_letters enable row level security;
alter table public.automation_idempotency_keys enable row level security;

drop policy if exists automation_dead_letters_owner_read on public.automation_dead_letters;
create policy automation_dead_letters_owner_read on public.automation_dead_letters
  for select to authenticated
  using (owner_id = auth.uid());

-- No browser/authenticated write policy is created for either reliability table.
-- The app backend uses the service role for durable inserts/updates and cleanup.
