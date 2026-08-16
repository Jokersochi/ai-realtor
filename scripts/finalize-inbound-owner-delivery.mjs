import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../apps/web/app/api/leads/inbound/route.ts", import.meta.url);
let source = readFileSync(file, "utf8");
const before = "owner_delivery = await sendOwnerSummaryBoth(sb, summary);";
const after = `owner_delivery = await sendOwnerSummaryBoth(sb, summary, {\n      idempotencyPrefix: \`${"${header.key}"}:owner-escalation\`,\n    });`;

if (!source.includes(before)) {
  if (source.includes("owner-escalation")) process.exit(0);
  throw new Error("Expected inbound owner-delivery call was not found");
}
source = source.replace(before, after);
writeFileSync(file, source);
