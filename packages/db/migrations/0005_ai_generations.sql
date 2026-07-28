-- Persist AI generation attempts for lead classification and replies.

do $$
begin
  create type public.ai_generation_status as enum ('started', 'success', 'fallback', 'failed');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.ai_generation_type as enum ('classification', 'reply');
exception when duplicate_object then null;
end $$;

create table if not exists public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  generation_type public.ai_generation_type not null,
  lead_id uuid references public.leads(id) on delete set null,
  property_id uuid references public.properties(id) on delete set null,
  owner_id uuid references auth.users(id) on delete set null,
  provider text,
  model text,
  status public.ai_generation_status not null default 'started',
  prompt_json jsonb not null default '{}'::jsonb,
  result_json jsonb,
  fallback_reason text,
  token_usage_json jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_ai_generations_lead_id
  on public.ai_generations(lead_id, started_at desc);
create index if not exists idx_ai_generations_property_id
  on public.ai_generations(property_id, started_at desc);
create index if not exists idx_ai_generations_owner_id
  on public.ai_generations(owner_id, started_at desc);
create index if not exists idx_ai_generations_status
  on public.ai_generations(status, started_at desc);

alter table public.ai_generations enable row level security;

drop policy if exists ai_generations_owner_read on public.ai_generations;
create policy ai_generations_owner_read on public.ai_generations
  for select to authenticated
  using (
    owner_id = auth.uid()
    or exists (
      select 1 from public.properties p
      where p.id = property_id and p.owner_id = auth.uid()
    )
  );
