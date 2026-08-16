import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../apps/web/lib/idempotency.ts", import.meta.url);
let source = readFileSync(file, "utf8");
source = source.replace("const PROCESSING_STALE_MS = 60_000;\n", "");
source = source.replace(
  "  const isStale = Date.now() - Date.parse(row.updated_at) >= PROCESSING_STALE_MS;\n  if (row.status === \"failed\" || isStale) {",
  "  if (row.status === \"failed\") {",
);
if (source.includes("PROCESSING_STALE_MS") || source.includes("|| isStale")) {
  throw new Error("processing idempotency stale-reclaim block was not removed");
}
writeFileSync(file, source);
