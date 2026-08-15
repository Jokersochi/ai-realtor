# Production Supabase migration policy

Production schema changes are managed against the canonical Supabase project `ai-realtor` before application deploy.

## Required order for schema-changing releases

1. Add and review the SQL migration in `packages/db/migrations`.
2. Apply the migration to the production Supabase project through the approved Supabase migration workflow.
3. Verify the expected schema change with a read-only query and run Supabase security/performance advisors when relevant.
4. Merge and deploy the application code that depends on the migration.

The Azure deployment workflow may also run tracked migrations automatically when `SUPABASE_DB_URL` is available as a GitHub secret or Azure App Setting. If it is unavailable, the workflow emits a warning and skips the migration step instead of blocking an already-verified deployment.

Never place database passwords or service-role credentials in the repository or client-side environment variables.
