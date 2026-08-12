alter table public.properties
  add column if not exists assigned_agent_id uuid references public.agents(id) on delete set null;

alter table public.leads
  add column if not exists assigned_agent_id uuid references public.agents(id) on delete set null;

create index if not exists properties_assigned_agent_id_idx
  on public.properties(assigned_agent_id);

create index if not exists leads_assigned_agent_id_idx
  on public.leads(assigned_agent_id);

-- Existing leads inherit the property's assigned agent when one is already configured.
update public.leads l
set assigned_agent_id = p.assigned_agent_id
from public.properties p
where l.property_id = p.id
  and l.assigned_agent_id is null
  and p.assigned_agent_id is not null;
