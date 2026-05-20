-- Seed data for the single pilot property.

insert into public.properties (
  id,
  owner_id,
  title,
  address,
  price_listing,
  price_floor,
  passport_json
) values (
  '00000000-0000-4000-8000-000000000001',
  null,
  'Квартира, пилотный объект',
  'demo address',
  9000000,
  8500000,
  '{
    "type": "apartment",
    "rooms": null,
    "area": null,
    "floor": null,
    "renovation": null,
    "documents": "уточнить у владельца",
    "description": "Пилотный объект для AI Realtor MVP"
  }'::jsonb
)
on conflict (id) do update set
  title = excluded.title,
  address = excluded.address,
  price_listing = excluded.price_listing,
  price_floor = excluded.price_floor,
  passport_json = excluded.passport_json,
  updated_at = now();
