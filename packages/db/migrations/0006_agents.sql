create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null check (char_length(name) between 1 and 120),
  specialization text not null check (char_length(specialization) between 1 and 240),
  personality text not null check (char_length(personality) between 1 and 1200),
  status text not null default 'idle' check (status in ('idle','active','negotiating','paused')),
  listings_count integer not null default 0 check (listings_count >= 0),
  deals_closed integer not null default 0 check (deals_closed >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agents_owner_id_idx on public.agents(owner_id);

alter table public.agents enable row level security;

drop policy if exists agents_owner_read on public.agents;
drop policy if exists agents_owner_write on public.agents;

create policy agents_owner_read on public.agents
  for select to authenticated
  using (owner_id = auth.uid());

create policy agents_owner_write on public.agents
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
