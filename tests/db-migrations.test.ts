import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationsDir = fileURLToPath(new URL("../packages/db/migrations/", import.meta.url));

function readMigrations() {
  return readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => ({
      file,
      sql: readFileSync(join(migrationsDir, file), "utf8"),
    }));
}

function stripLineComments(sql: string) {
  return sql.replace(/--.*$/gm, "");
}

function captureNames(sql: string, pattern: RegExp) {
  const names = new Set<string>();

  for (const match of sql.matchAll(pattern)) {
    const name = match[1];
    if (name) {
      names.add(name.toLowerCase());
    }
  }

  return names;
}

describe("database migrations", () => {
  it("do not use invalid nullable column syntax", () => {
    const offenders = readMigrations().flatMap(({ file, sql }) => {
      const matches = stripLineComments(sql).match(/\bnullable\b/gi);
      return matches ? [`${file}: ${matches.join(", ")}`] : [];
    });

    expect(offenders).toEqual([]);
  });

  it("enable row level security for every public table they create", () => {
    const sql = stripLineComments(readMigrations().map((migration) => migration.sql).join("\n"));
    const createdTables = captureNames(
      sql,
      /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_][a-z0-9_]*)\b/gi,
    );
    const rlsEnabledTables = captureNames(
      sql,
      /\balter\s+table\s+public\.([a-z_][a-z0-9_]*)\s+enable\s+row\s+level\s+security\b/gi,
    );

    const tablesWithoutRls = [...createdTables]
      .filter((table) => !rlsEnabledTables.has(table))
      .sort();

    expect(createdTables.size).toBeGreaterThan(0);
    expect(tablesWithoutRls).toEqual([]);
  });

  it("defines the issue #35 DLQ and durable idempotency primitives", () => {
    const migration = readMigrations().find(({ file }) => file === "0008_n8n_reliability.sql");
    expect(migration).toBeDefined();

    const sql = stripLineComments(migration?.sql ?? "");
    expect(sql).toContain("create table if not exists public.automation_dead_letters");
    expect(sql).toContain("create table if not exists public.automation_idempotency_keys");
    expect(sql).toContain("create unique index if not exists idx_automation_dead_letters_dedupe_key");
    expect(sql).toContain("create unique index if not exists idx_lead_messages_idempotency_key_unique");
    expect(sql).toContain("create unique index if not exists idx_outbound_messages_idempotency_key_unique");
    expect(sql).toContain("create unique index if not exists idx_viewings_lead_scheduled_unique");
    expect(sql).toContain("create or replace function public.cleanup_automation_reliability_rows()");
    expect(sql).toContain("grant execute on function public.cleanup_automation_reliability_rows() to service_role");
  });

  it("keeps reliability writes service-role-only while allowing owner DLQ reads", () => {
    const migration = readMigrations().find(({ file }) => file === "0008_n8n_reliability.sql");
    const sql = stripLineComments(migration?.sql ?? "");

    expect(sql).toContain("create policy automation_dead_letters_owner_read");
    expect(sql).toContain("using (owner_id = auth.uid())");
    expect(sql).not.toMatch(/create\s+policy\s+\w+\s+on\s+public\.automation_dead_letters\s+for\s+(insert|update|all)/i);
    expect(sql).not.toMatch(/create\s+policy\s+\w+\s+on\s+public\.automation_idempotency_keys\s+for\s+(insert|update|all)/i);
  });
});
