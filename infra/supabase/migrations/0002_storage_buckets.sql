-- Бакеты Supabase Storage для ai-realtor.
-- Запуск: supabase db push или psql <DATABASE_URL> -f 0002_storage_buckets.sql.

-- Фото объектов (публичные, с подписанными URL на запись).
insert into storage.buckets (id, name, public)
values ('property-photos', 'property-photos', true)
on conflict (id) do nothing;

-- Сгенерированные документы (приватные, signed URLs).
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

-- Скриншоты/HAR с публикации для дебага (приватные).
insert into storage.buckets (id, name, public)
values ('publish-artifacts', 'publish-artifacts', false)
on conflict (id) do nothing;

-- RLS: чтение фото — всем (бакет публичный), запись — только аутентифицированным
-- пользователям своего агентства. Путь: {agencyId}/{propertyId}/{filename}.

create policy if not exists "property_photos_insert_own_agency"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'property-photos'
    and (storage.foldername(name))[1] = (auth.jwt() ->> 'agency_id')
  );

create policy if not exists "property_photos_update_own_agency"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'property-photos'
    and (storage.foldername(name))[1] = (auth.jwt() ->> 'agency_id')
  );

create policy if not exists "property_photos_delete_own_agency"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'property-photos'
    and (storage.foldername(name))[1] = (auth.jwt() ->> 'agency_id')
  );

create policy if not exists "documents_select_own_agency"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[2] = (auth.jwt() ->> 'agency_id')
  );
