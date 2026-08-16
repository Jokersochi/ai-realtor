import { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { correlationContext } from "@/lib/correlation";
import { jsonError, jsonOk, requireAutomationSecret, validationError } from "@/lib/http";
import {
  acquireIdempotency,
  completeIdempotency,
  failIdempotency,
  hashIdempotencyRequest,
  readIdempotencyKey,
} from "@/lib/idempotency";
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
  const { data: property, error: propertyError } = await sb
    .from("properties")
    .select("owner_id")
    .eq("id", propertyId)
    .maybeSingle();
  if (propertyError) {
    return jsonError("database_error", 500, propertyError.message, "Failed to load property.", correlation.correlationId);
  }
  if (!property?.owner_id) {
    return jsonError("property_not_found", 404, undefined, "Property not found.", correlation.correlationId);
  }

  const reportTimeZone = process.env.AI_REALTOR_REPORT_TIME_ZONE ?? "Europe/Moscow";
  const reportDate = dateInTimeZone(new Date(), reportTimeZone);
  const expectedKey = `daily-summary:${propertyId}:${reportDate}`;
  const header = readIdempotencyKey(req);
  if (!header.ok) return jsonError(header.code, 400, undefined, header.code, correlation.correlationId);
  if (header.key !== expectedKey) {
    return jsonError(
      "idempotency_key_mismatch",
      409,
      { expected: expectedKey },
      "Daily-summary Idempotency-Key must match property and report date.",
      correlation.correlationId,
    );
  }

  const requestHash = hashIdempotencyRequest("daily-summary", {
    property_id: propertyId,
    report_date: reportDate,
    report_time_zone: reportTimeZone,
  });
  const acquired = await acquireIdempotency(sb, {
    key: header.key,
    operation: "daily-summary",
    requestHash,
    ownerId: property.owner_id,
  });

  if (acquired.state === "cached") return jsonOk(acquired.response, acquired.status, correlation.correlationId);
  if (acquired.state === "conflict") {
    return jsonError(
      "idempotency_conflict",
      409,
      undefined,
      "Idempotency-Key was already used with a different request.",
      correlation.correlationId,
    );
  }
  if (acquired.state === "processing") {
    return jsonError(
      "idempotency_in_progress",
      409,
      undefined,
      "An identical request is already being processed.",
      correlation.correlationId,
    );
  }
  const idempotency = { key: acquired.key, requestHash: acquired.requestHash };

  const run = automationRunSchema.safeParse({
    workflow_name: typeof body.workflow_name === "string" ? body.workflow_name : "daily-report",
    status: "started",
    payload_hash: typeof body.payload_hash === "string" ? body.payload_hash : null,
    payload_json: {
      ...body,
      property_id: propertyId,
      owner_id: property.owner_id,
      report_date: reportDate,
      report_time_zone: reportTimeZone,
      correlation_id: correlation.correlationId,
      n8n_execution_id: correlation.n8nExecutionId,
      idempotency_key: header.key,
    },
  });
  if (!run.success) {
    await failIdempotency(sb, { ...idempotency, errorCode: "validation_error" });
    return validationError(run.error, correlation.correlationId);
  }

  const { data: automationRun } = await sb.from("automation_runs").insert(run.data).select().single();
  const summary = await buildDailyOwnerSummary(sb, { propertyId });
  const delivery = await sendOwnerSummaryBoth(sb, summary, {
    idempotencyPrefix: `${header.key}:owner-summary`,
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

  if (automationRun) {
    await sb
      .from("automation_runs")
      .update({ status: "success", finished_at: new Date().toISOString() })
      .eq("id", automationRun.id);
  }

  const responseData = { summary, delivery, report_date: reportDate, report_time_zone: reportTimeZone };
  const completion = await completeIdempotency(sb, {
    ...idempotency,
    response: responseData,
    status: 200,
  });
  if (completion.error) {
    return jsonError(
      "idempotency_persist_failed",
      500,
      completion.error.message,
      "Summary was delivered but the idempotency result could not be persisted.",
      correlation.correlationId,
    );
  }

  await audit("property", propertyId, "owner.daily_summary", {
    summary,
    delivery,
    automation_run_id: automationRun?.id ?? null,
    owner_id: property.owner_id,
    report_date: reportDate,
    report_time_zone: reportTimeZone,
    correlation_id: correlation.correlationId,
    n8n_execution_id: correlation.n8nExecutionId,
    idempotency_key: header.key,
  });

  return jsonOk(responseData, 200, correlation.correlationId);
}

function dateInTimeZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
