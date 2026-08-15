-- Production hardening for AI Realtor v1.

create extension if not exists "btree_gist";

do $$
begin
  create type public.outbound_status as enum ('pending', 'sent', 'failed', 'not_configured');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.automation_status as enum ('started', 'success', 'failed', 'skipped');
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.properties
    add constraint properties_owner_id_auth_users_fk
    foreign key (owner_id) references auth.users(id) on delete cascade not valid;
exception when duplicate_object then null;
end $$;

create table if not exists public.outbound_messages (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  channel text not null,
  recipient text,
  message_text text not null,
  status public.outbound_status not null default 'pending',
  provider text not null,
  provider_message_id text,
  error_message text,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  workflow_name text not null,
  status public.automation_status not null default 'started',
  payload_hash text,
  payload_json jsonb not null default '{}'::jsonb,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists public.owner_integrations (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  telegram_chat_id text,
  whatsapp_recipient text,
  n8n_workspace text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rate_limit_buckets (
  key text primary key,
  count integer not null default 0,
  reset_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_leads_created_temperature_status
  on public.leads(created_at desc, temperature, status);
drop index if exists public.idx_leads_source_external_id_unique;
create unique index if not exists idx_leads_property_source_external_id_unique
  on public.leads(property_id, source, external_id)
  where external_id is not null;
create index if not exists idx_viewings_scheduled_status
  on public.viewings(scheduled_at, status);
create index if not exists idx_outbound_messages_lead_id
  on public.outbound_messages(lead_id, created_at desc);
create index if not exists idx_outbound_messages_status
  on public.outbound_messages(status, created_at desc);
create index if not exists idx_automation_runs_workflow_status
  on public.automation_runs(workflow_name, status, started_at desc);
create index if not exists idx_audit_logs_owner_id
  on public.audit_logs((payload->>'owner_id'), created_at desc);
create index if not exists idx_rate_limit_buckets_reset_at
  on public.rate_limit_buckets(reset_at);

create or replace function public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table(ok boolean, retry_after integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  current_bucket public.rate_limit_buckets%rowtype;
  now_ts timestamptz := now();
begin
  if p_key is null or length(p_key) = 0 or p_limit <= 0 or p_window_seconds <= 0 then
    ok := false;
    retry_after := greatest(p_window_seconds, 1);
    return next;
    return;
  end if;

  select *
    into current_bucket
    from public.rate_limit_buckets
    where key = p_key
    for update;

  if not found then
    insert into public.rate_limit_buckets(key, count, reset_at, updated_at)
    values (p_key, 1, now_ts + make_interval(secs => p_window_seconds), now_ts);
    ok := true;
    retry_after := 0;
    return next;
    return;
  end if;

  if current_bucket.reset_at <= now_ts then
    update public.rate_limit_buckets
      set count = 1,
          reset_at = now_ts + make_interval(secs => p_window_seconds),
          updated_at = now_ts
      where key = p_key;
    ok := true;
    retry_after := 0;
    return next;
    return;
  end if;

  if current_bucket.count >= p_limit then
    ok := false;
    retry_after := greatest(ceil(extract(epoch from (current_bucket.reset_at - now_ts)))::integer, 1);
    return next;
    return;
  end if;

  update public.rate_limit_buckets
    set count = count + 1,
        updated_at = now_ts
    where key = p_key;
  ok := true;
  retry_after := 0;
  return next;
end $$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public;
revoke all on function public.consume_rate_limit(text, integer, integer) from anon;
revoke all on function public.consume_rate_limit(text, integer, integer) from authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

do $$
begin
  if not exists (
    select 1
      from pg_constraint c
      join pg_class r on r.oid = c.conrelid
      join pg_namespace n on n.oid = r.relnamespace
     where n.nspname = 'public'
       and r.relname = 'viewings'
       and c.conname = 'viewings_no_overlap_active'
  ) then
    alter table public.viewings
      add constraint viewings_no_overlap_active
      exclude using gist (
        property_id with =,
        tstzrange(scheduled_at, ends_at, '[)') with &&
      )
      where (status in ('requested', 'awaiting_confirmation', 'confirmed'));
  end if;
end $$;

create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs are immutable';
end $$;

drop trigger if exists tg_audit_logs_no_update on public.audit_logs;
create trigger tg_audit_logs_no_update
  before update on public.audit_logs
  for each row execute function public.prevent_audit_log_mutation();

drop trigger if exists tg_audit_logs_no_delete on public.audit_logs;
create trigger tg_audit_logs_no_delete
  before delete on public.audit_logs
  for each row execute function public.prevent_audit_log_mutation();

create or replace function public.require_property_owner()
returns trigger
language plpgsql as $$
begin
  if new.owner_id is null and new.id <> '00000000-0000-4000-8000-000000000001'::uuid then
    raise exception 'owner_id is required for production properties';
  end if;
  return new;
end $$;

drop trigger if exists tg_properties_require_owner on public.properties;
create trigger tg_properties_require_owner
  before insert or update on public.properties
  for each row execute function public.require_property_owner();

alter table public.outbound_messages enable row level security;
alter table public.automation_runs enable row level security;
alter table public.owner_integrations enable row level security;
alter table public.rate_limit_buckets enable row level security;

drop policy if exists properties_owner_read on public.properties;
drop policy if exists properties_owner_write on public.properties;
drop policy if exists leads_owner_read on public.leads;
drop policy if exists leads_owner_write on public.leads;
drop policy if exists lead_messages_owner_read on public.lead_messages;
drop policy if exists lead_messages_owner_write on public.lead_messages;
drop policy if exists viewings_owner_read on public.viewings;
drop policy if exists viewings_owner_write on public.viewings;
drop policy if exists audit_logs_owner_read on public.audit_logs;
drop policy if exists outbound_messages_owner_read on public.outbound_messages;
drop policy if exists outbound_messages_owner_insert on public.outbound_messages;
drop policy if exists automation_runs_owner_read on public.automation_runs;
drop policy if exists owner_integrations_self on public.owner_integrations;

create policy properties_owner_read on public.properties
  for select to authenticated using (owner_id = auth.uid());
create policy properties_owner_write on public.properties
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy leads_owner_read on public.leads
  for select to authenticated
  using (exists (select 1 from public.properties p where p.id = property_id and p.owner_id = auth.uid()));
create policy leads_owner_write on public.leads
  for all to authenticated
  using (exists (select 1 from public.properties p where p.id = property_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.properties p where p.id = property_id and p.owner_id = auth.uid()));

create policy lead_messages_owner_read on public.lead_messages
  for select to authenticated
  using (exists (
    select 1 from public.leads l
    join public.properties p on p.id = l.property_id
    where l.id = lead_id and p.owner_id = auth.uid()
  ));
create policy lead_messages_owner_write on public.lead_messages
  for all to authenticated
  using (exists (
    select 1 from public.leads l
    join public.properties p on p.id = l.property_id
    where l.id = lead_id and p.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.leads l
    join public.properties p on p.id = l.property_id
    where l.id = lead_id and p.owner_id = auth.uid()
  ));

create policy viewings_owner_read on public.viewings
  for select to authenticated
  using (exists (select 1 from public.properties p where p.id = property_id and p.owner_id = auth.uid()));
create policy viewings_owner_write on public.viewings
  for all to authenticated
  using (exists (select 1 from public.properties p where p.id = property_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.properties p where p.id = property_id and p.owner_id = auth.uid()));

create policy audit_logs_owner_read on public.audit_logs
  for select to authenticated
  using ((payload->>'owner_id')::uuid = auth.uid());

create policy outbound_messages_owner_read on public.outbound_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.leads l
      join public.properties p on p.id = l.property_id
      where l.id = lead_id and p.owner_id = auth.uid()
    )
    or exists (
      select 1 from public.properties p
      where p.id::text = metadata_json #>> '{owner_summary,property_id}'
        and p.owner_id = auth.uid()
    )
  );

create policy outbound_messages_owner_insert on public.outbound_messages
  for insert to authenticated
  with check (
    lead_id is not null
    and exists (
      select 1 from public.leads l
      join public.properties p on p.id = l.property_id
      where l.id = lead_id and p.owner_id = auth.uid()
    )
  );

create policy automation_runs_owner_read on public.automation_runs
  for select to authenticated
  using ((payload_json->>'owner_id')::uuid = auth.uid());

create policy owner_integrations_self on public.owner_integrations
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
