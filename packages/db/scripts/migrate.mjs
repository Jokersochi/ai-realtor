import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const dbUrl = process.env.SUPABASE_DB_URL;
if (!dbUrl) {
  console.error("SUPABASE_DB_URL is required.");
  process.exit(1);
}

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "../migrations");
const files = readdirSync(migrationsDir)
  .filter((file) => file.endsWith(".sql"))
  // 0004 is the canonical production RLS hardening migration; 0002 is a
  // legacy permissive baseline and must never run in production.
  .filter((file) => !file.includes("_seed"))
  .filter((file) => file !== "0002_rls.sql")
  .sort();

function runPsql({ sql, query = false }) {
  const args = [dbUrl, "-X", "-v", "ON_ERROR_STOP=1"];
  if (query) args.push("-A", "-t", "-q", "-c", sql);

  const result = spawnSync("psql", args, {
    input: query ? undefined : sql,
    encoding: "utf8",
    stdio: query ? ["ignore", "pipe", "inherit"] : ["pipe", "inherit", "inherit"],
  });

  if (result.error) {
    console.error(`Failed to execute psql: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
  return query ? (result.stdout ?? "").trim() : "";
}

runPsql({
  sql: `
    create table if not exists public.schema_migrations (
      filename text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    );
    revoke all on public.schema_migrations from anon, authenticated;
  `,
});

const rows = runPsql({
  query: true,
  sql: "select filename || '|' || checksum from public.schema_migrations order by filename;",
});
const applied = new Map(
  rows
    ? rows.split("\n").map((row) => {
        const separator = row.indexOf("|");
        return [row.slice(0, separator), row.slice(separator + 1)];
      })
    : [],
);

let appliedNow = 0;
for (const file of files) {
  const sql = readFileSync(join(migrationsDir, file), "utf8");
  const checksum = createHash("sha256").update(sql).digest("hex");
  const previousChecksum = applied.get(file);

  if (previousChecksum) {
    if (previousChecksum !== checksum) {
      console.error(`Applied migration ${file} changed on disk. Create a new migration instead of editing history.`);
      process.exit(1);
    }
    console.log(`Skip ${file}: already applied.`);
    continue;
  }

  console.log(`Applying ${file}...`);
  const safeFile = file.replaceAll("'", "''");
  runPsql({
    sql: `begin;\n${sql}\ninsert into public.schema_migrations(filename, checksum) values ('${safeFile}', '${checksum}');\ncommit;`,
  });
  appliedNow += 1;
}

console.log(`Database migrations complete. Applied ${appliedNow}; already current ${files.length - appliedNow}. Seed files and legacy 0002_rls.sql are intentionally excluded; use npm run db:seed explicitly.`);
