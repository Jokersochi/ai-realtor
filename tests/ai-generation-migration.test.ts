import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const migrationSql = readFileSync(join(repoRoot, "packages/db/migrations/0005_ai_generations.sql"), "utf8");

describe("AI generation migration", () => {
  it("creates the ai_generations audit table with owner-visible metadata", () => {
    expect(migrationSql).toContain("create table if not exists public.ai_generations");
    expect(migrationSql).toContain("generation_type public.ai_generation_type not null");
    expect(migrationSql).toContain("owner_id uuid references auth.users(id) on delete set null");
    expect(migrationSql).toContain("prompt_json jsonb not null default '{}'::jsonb");
    expect(migrationSql).toContain("token_usage_json jsonb");
    expect(migrationSql).toContain("alter table public.ai_generations enable row level security");
    expect(migrationSql).toContain("create policy ai_generations_owner_read");
  });

  it("adds lookup indexes for lead, property, owner, and status investigation flows", () => {
    expect(migrationSql).toContain("idx_ai_generations_lead_id");
    expect(migrationSql).toContain("idx_ai_generations_property_id");
    expect(migrationSql).toContain("idx_ai_generations_owner_id");
    expect(migrationSql).toContain("idx_ai_generations_status");
  });
});
