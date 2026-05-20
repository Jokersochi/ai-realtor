-- RLS baseline for owner-scoped MVP. Migration 0004 hardens these policies for
-- production by requiring authenticated owner scope and adding operational tables.

alter table public.properties enable row level security;
alter table public.leads enable row level security;
alter table public.lead_messages enable row level security;
alter table public.viewings enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists properties_owner_read on public.properties;
drop policy if exists properties_owner_write on public.properties;
drop policy if exists leads_owner_read on public.leads;
drop policy if exists leads_owner_write on public.leads;
drop policy if exists lead_messages_owner_read on public.lead_messages;
drop policy if exists lead_messages_owner_write on public.lead_messages;
drop policy if exists viewings_owner_read on public.viewings;
drop policy if exists viewings_owner_write on public.viewings;
drop policy if exists audit_logs_owner_read on public.audit_logs;

create policy properties_owner_read on public.properties
  for select to authenticated
  using (owner_id is null or owner_id = auth.uid());

create policy properties_owner_write on public.properties
  for all to authenticated
  using (owner_id is null or owner_id = auth.uid())
  with check (owner_id is null or owner_id = auth.uid());

create policy leads_owner_read on public.leads
  for select to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = property_id and (p.owner_id is null or p.owner_id = auth.uid())
    )
  );

create policy leads_owner_write on public.leads
  for all to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = property_id and (p.owner_id is null or p.owner_id = auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = property_id and (p.owner_id is null or p.owner_id = auth.uid())
    )
  );

create policy lead_messages_owner_read on public.lead_messages
  for select to authenticated
  using (
    exists (
      select 1
      from public.leads l
      join public.properties p on p.id = l.property_id
      where l.id = lead_id and (p.owner_id is null or p.owner_id = auth.uid())
    )
  );

create policy lead_messages_owner_write on public.lead_messages
  for all to authenticated
  using (
    exists (
      select 1
      from public.leads l
      join public.properties p on p.id = l.property_id
      where l.id = lead_id and (p.owner_id is null or p.owner_id = auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.leads l
      join public.properties p on p.id = l.property_id
      where l.id = lead_id and (p.owner_id is null or p.owner_id = auth.uid())
    )
  );

create policy viewings_owner_read on public.viewings
  for select to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = property_id and (p.owner_id is null or p.owner_id = auth.uid())
    )
  );

create policy viewings_owner_write on public.viewings
  for all to authenticated
  using (
    exists (
      select 1 from public.properties p
      where p.id = property_id and (p.owner_id is null or p.owner_id = auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.properties p
      where p.id = property_id and (p.owner_id is null or p.owner_id = auth.uid())
    )
  );

create policy audit_logs_owner_read on public.audit_logs
  for select to authenticated
  using (true);

-- service_role bypasses RLS in Supabase and is required for server-side API routes,
-- inbound webhooks and n8n workflows.
