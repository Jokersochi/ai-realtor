import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../apps/web/app/api/owner/daily-summary/route.ts", import.meta.url);
let source = readFileSync(file, "utf8");
const needle = `  const delivery = await sendOwnerSummaryBoth(sb, summary, {
    idempotencyPrefix: \`${"${header.key}"}:owner-summary\`,
  });

  if (automationRun) {`;
const replacement = `  const delivery = await sendOwnerSummaryBoth(sb, summary, {
    idempotencyPrefix: \`${"${header.key}"}:owner-summary\`,
  });

  if (!delivery.telegram.ok) {
    if (automationRun) {
      await sb
        .from("automation_runs")
        .update({
          status: "failed",
          error_message: "telegram_delivery_failed",
          finished_at: new Date().toISOString(),
        })
        .eq("id", automationRun.id);
    }
    await failIdempotency(sb, {
      ...idempotency,
      errorCode: "telegram_delivery_failed",
    });
    return jsonError(
      "telegram_delivery_failed",
      502,
      undefined,
      "Telegram owner summary delivery failed.",
      correlation.correlationId,
    );
  }

  if (automationRun) {`;
if (!source.includes(needle)) {
  if (source.includes('"telegram_delivery_failed"')) process.exit(0);
  throw new Error("Expected daily-summary delivery block was not found");
}
source = source.replace(needle, replacement);
writeFileSync(file, source);
