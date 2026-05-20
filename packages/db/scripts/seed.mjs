import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const dbUrl = process.env.SUPABASE_DB_URL;
if (!dbUrl) {
  console.error("SUPABASE_DB_URL is required.");
  process.exit(1);
}

const seedPath = join(dirname(fileURLToPath(import.meta.url)), "../migrations/0003_seed.sql");
const sql = readFileSync(seedPath, "utf8");
const result = spawnSync("psql", [dbUrl, "-v", "ON_ERROR_STOP=1"], {
  input: sql,
  stdio: ["pipe", "inherit", "inherit"],
});

if ((result.status ?? 0) !== 0) {
  process.exit(result.status ?? 1);
}

const ownerUserId = process.env.SUPABASE_OWNER_USER_ID;
if (!ownerUserId && process.env.NODE_ENV === "production") {
  console.error("SUPABASE_OWNER_USER_ID is required for production seed.");
  process.exit(1);
}

if (ownerUserId) {
  const claimSql = `
    update public.properties
    set owner_id = '${ownerUserId.replace(/'/g, "''")}'::uuid, updated_at = now()
    where id = '00000000-0000-4000-8000-000000000001'::uuid;
  `;
  const claim = spawnSync("psql", [dbUrl, "-v", "ON_ERROR_STOP=1"], {
    input: claimSql,
    stdio: ["pipe", "inherit", "inherit"],
  });
  process.exit(claim.status ?? 0);
}

process.exit(0);
