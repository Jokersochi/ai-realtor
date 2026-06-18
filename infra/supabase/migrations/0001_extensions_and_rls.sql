-- AI-Realtor: расширения Postgres + RLS-политики.
-- Применяется ПОСЛЕ `prisma migrate deploy` (который создаёт таблицы).
-- В Supabase таблицы живут в схеме public.

-- ========== 1. Extensions ==========
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS vector;
-- CREATE EXTENSION IF NOT EXISTS pgsodium; -- Supabase Vault; включается в панели

-- ========== 2. pgvector index для RAG ==========
-- ivfflat с cosine-метрикой. lists≈sqrt(rows); для старта 100 хватит.
CREATE INDEX IF NOT EXISTS property_embeddings_embedding_idx
  ON property_embeddings
  USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

-- ========== 3. Helper для чтения tenant-ID ==========
-- Web/worker выставляют через `SET LOCAL app.current_agency_id='<uuid>'`
-- либо через JWT claim (auth.jwt()->>'agency_id') при использовании Supabase Auth.
CREATE OR REPLACE FUNCTION current_agency_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    NULLIF(current_setting('app.current_agency_id', true), '')::uuid,
    (auth.jwt() ->> 'agency_id')::uuid
  );
$$;

-- ========== 4. RLS политики на все tenant-таблицы ==========
-- Паттерн: SELECT/INSERT/UPDATE/DELETE разрешены только если agency_id = current_agency_id().
-- service_role в Supabase обходит RLS автоматически (нужно для worker'а).

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'agencies',
    'memberships',
    'properties',
    'property_embeddings',
    'listings',
    'platform_credentials',
    'leads',
    'conversations',
    'messages',
    'documents',
    'subscriptions',
    'payments',
    'usage_records',
    'audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
  END LOOP;
END $$;

-- agencies: user видит только свои (через membership)
DROP POLICY IF EXISTS agencies_select ON agencies;
CREATE POLICY agencies_select ON agencies FOR SELECT
  USING (id = current_agency_id());

DROP POLICY IF EXISTS agencies_update ON agencies;
CREATE POLICY agencies_update ON agencies FOR UPDATE
  USING (id = current_agency_id());

-- property_embeddings: доступ через property.agency_id
DROP POLICY IF EXISTS property_embeddings_all ON property_embeddings;
CREATE POLICY property_embeddings_all ON property_embeddings
  USING (EXISTS (
    SELECT 1 FROM properties p
    WHERE p.id = property_embeddings."propertyId"
      AND p."agencyId" = current_agency_id()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM properties p
    WHERE p.id = property_embeddings."propertyId"
      AND p."agencyId" = current_agency_id()
  ));

-- listings: доступ через property
DROP POLICY IF EXISTS listings_all ON listings;
CREATE POLICY listings_all ON listings
  USING (EXISTS (
    SELECT 1 FROM properties p
    WHERE p.id = listings."propertyId"
      AND p."agencyId" = current_agency_id()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM properties p
    WHERE p.id = listings."propertyId"
      AND p."agencyId" = current_agency_id()
  ));

-- conversations: через lead
DROP POLICY IF EXISTS conversations_all ON conversations;
CREATE POLICY conversations_all ON conversations
  USING (EXISTS (
    SELECT 1 FROM leads l
    WHERE l.id = conversations."leadId"
      AND l."agencyId" = current_agency_id()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM leads l
    WHERE l.id = conversations."leadId"
      AND l."agencyId" = current_agency_id()
  ));

-- messages: через conversation → lead
DROP POLICY IF EXISTS messages_all ON messages;
CREATE POLICY messages_all ON messages
  USING (EXISTS (
    SELECT 1 FROM conversations c
    JOIN leads l ON l.id = c."leadId"
    WHERE c.id = messages."conversationId"
      AND l."agencyId" = current_agency_id()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM conversations c
    JOIN leads l ON l.id = c."leadId"
    WHERE c.id = messages."conversationId"
      AND l."agencyId" = current_agency_id()
  ));

-- payments: через subscription
DROP POLICY IF EXISTS payments_all ON payments;
CREATE POLICY payments_all ON payments
  USING (EXISTS (
    SELECT 1 FROM subscriptions s
    WHERE s.id = payments."subscriptionId"
      AND s."agencyId" = current_agency_id()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM subscriptions s
    WHERE s.id = payments."subscriptionId"
      AND s."agencyId" = current_agency_id()
  ));

-- Остальные tenant-таблицы с прямым agencyId
DO $$
DECLARE
  tbl TEXT;
  direct_tables TEXT[] := ARRAY[
    'memberships',
    'properties',
    'platform_credentials',
    'leads',
    'documents',
    'subscriptions',
    'usage_records',
    'audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY direct_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_all ON %I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_all ON %I USING ("agencyId" = current_agency_id()) WITH CHECK ("agencyId" = current_agency_id())',
      tbl, tbl
    );
  END LOOP;
END $$;
