-- AI Realtor money v1: core Supabase schema.
-- Source of truth for one pilot property, inbound leads, showings and audit.

create extension if not exists "pgcrypto";

do $$
begin
  create type public.lead_status as enum (
    'new',
    'in_conversation',
    'awaiting_phone',
    'viewing_requested',
    'viewing_scheduled',
    'viewing_confirmed',
    'viewing_done',
    'paused',
    'escalated',
    'closed'
  );
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.lead_temperature as enum ('cold', 'warm', 'hot');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.viewing_status as enum (
    'requested',
    'awaiting_confirmation',
    'confirmed',
    'completed',
    'cancelled',
    'no_show'
  );
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.message_direction as enum ('inbound', 'outbound', 'internal');
exception when duplicate_object then null;
end $$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid nullable,
  title text not null,
  address text not null,
  price_listing numeric not null,
  price_floor numeric not null,
  passport_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint properties_price_floor_lte_listing check (price_floor <= price_listing),
  constraint properties_price_floor_money_v1 check (price_floor >= 8500000)
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  external_id text nullable,
  source text not null,
  name text nullable,
  phone text nullable,
  channel text not null,
  first_message text nullable,
  temperature public.lead_temperature not null default 'cold',
  status public.lead_status not null default 'new',
  escalated_to_owner boolean not null default false,
  no_show_count int not null default 0,
  manual_confirmation_required boolean not null default false,
  last_message_at timestamptz nullable,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lead_messages (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  external_message_id text nullable,
  direction public.message_direction not null,
  channel text not null,
  message_text text not null,
  ai_generated boolean not null default false,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.viewings (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  scheduled_at timestamptz not null,
  ends_at timestamptz not null,
  status public.viewing_status not null default 'requested',
  confirmation_status text not null default 'pending',
  no_show_flag boolean not null default false,
  confirmed_at timestamptz nullable,
  cancelled_at timestamptz nullable,
  completed_at timestamptz nullable,
  reminder_2h_sent_at timestamptz nullable,
  reminder_30m_sent_at timestamptz nullable,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint viewings_ends_after_start check (ends_at > scheduled_at)
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  action_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_properties_owner_id on public.properties(owner_id);
create index if not exists idx_leads_property_id on public.leads(property_id);
create index if not exists idx_leads_status on public.leads(status);
create index if not exists idx_leads_temperature on public.leads(temperature);
create unique index if not exists idx_leads_source_external_id_unique
  on public.leads(source, external_id)
  where external_id is not null;
create index if not exists idx_lead_messages_lead_id on public.lead_messages(lead_id);
create index if not exists idx_viewings_property_id on public.viewings(property_id);
create index if not exists idx_viewings_lead_id on public.viewings(lead_id);
create index if not exists idx_viewings_status on public.viewings(status);
create index if not exists idx_viewings_scheduled_at on public.viewings(scheduled_at);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type, entity_id);
create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

drop trigger if exists tg_properties_touch_updated_at on public.properties;
create trigger tg_properties_touch_updated_at
  before update on public.properties
  for each row execute function public.touch_updated_at();

drop trigger if exists tg_leads_touch_updated_at on public.leads;
create trigger tg_leads_touch_updated_at
  before update on public.leads
  for each row execute function public.touch_updated_at();

drop trigger if exists tg_viewings_touch_updated_at on public.viewings;
create trigger tg_viewings_touch_updated_at
  before update on public.viewings
  for each row execute function public.touch_updated_at();
