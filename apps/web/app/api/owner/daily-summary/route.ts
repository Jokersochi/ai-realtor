import { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { correlationContext } from "@/lib/correlation";
import { jsonOk, requireAutomationSecret, validationError } from "@/lib/http";
import { buildDailyOwnerSummary } from "@/lib/services/owner-summary-service";
import { sendOwnerSummaryBoth } from "@/lib/services/outbound-service";
import { serviceClient } from "@/lib/supabase-server";
import { automationRunSchema, PILOT_PROPERTY_ID } from "@ai-realtor/shared";

export async function POST(req: NextRequest) {
  const correlation = correlationContext(req);
  const secretError = requireAutomationSecret(req);
  if (secretError) return secretError;

  const sb = serviceClient();
  const bodyRaw = await req.json().catch(() => ({}));
  const body =
    bodyRaw && typeof bodyRaw === "object" && !Array.isArray(bodyRaw)
      ? (bodyRaw as Record<string, unknown>)
      : {};
  const propertyId = typeof body.property_id === "string" ? body.property_id : PILOT_PROPERTY_ID;
  const { data: property } = await sb
    .from("properties")
    .select("owner_id")
    .eq("id", propertyId)
    .maybeSingle();

  const run = automationRunSchema.safeParse({
    workflow_name: typeof body.workflow_name === "string" ? body.workflow_name : "daily-report",
    status: "started",
    payload_hash: typeof body.payload_hash === "string" ? body.payload_hash : null,
    payload_json: {
      ...body,
      property_id: propertyId,
      owner_id: property?.owner_id ?? null,
      correlation_id: correlation.correlationId,
      n8n_execution_id: correlation.n8nExecutionId,
    },
  });
  if (!run.success) return validationError(run.error, correlation.correlationId);

  const { data: automationRun } = await sb.from("automation_runs").insert(run.data).select().single();
  const summary = await buildDailyOwnerSummary(sb, { propertyId });
  const delivery = await sendOwnerSummaryBoth(sb, summary);

  if (automationRun) {
    await sb
      .from("automation_runs")
      .update({ status: "success", finished_at: new Date().toISOString() })
      .eq("id", automationRun.id);
  }

  await audit("property", propertyId, "owner.daily_summary", {
    summary,
    delivery,
    automation_run_id: automationRun?.id ?? null,
    owner_id: property?.owner_id ?? null,
    correlation_id: correlation.correlationId,
    n8n_execution_id: correlation.n8nExecutionId,
  });

  return jsonOk({ summary, delivery }, 200, correlation.correlationId);
}
