-- Persist AI generation attempts so inbound processing can link messages to the
-- prompts and provider results that produced them.

create table if not exists public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  generation_type text not null check (generation_type in ('classification', 'reply')),
  lead_id uuid references public.leads(id) on delete set null,
  property_id uuid not null references public.properties(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete set null,
  provider text,
  model text,
  status text not null default 'started' check (status in ('started', 'success', 'fallback', 'failed')),
  prompt_json jsonb not null default '{}'::jsonb,
  result_json jsonb,
  token_usage_json jsonb,
  fallback_reason text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_ai_generations_lead_id
  on public.ai_generations(lead_id, created_at desc);
create index if not exists idx_ai_generations_property_id
  on public.ai_generations(property_id, created_at desc);
create index if not exists idx_ai_generations_owner_id
  on public.ai_generations(owner_id, created_at desc);
create index if not exists idx_ai_generations_status
  on public.ai_generations(status, created_at desc);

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
    or exists (
      select 1
      from public.leads l
      join public.properties p on p.id = l.property_id
      where l.id = lead_id and p.owner_id = auth.uid()
    )
  );
