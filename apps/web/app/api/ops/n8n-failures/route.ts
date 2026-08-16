import { NextRequest } from "next/server";
import { n8nFailureSchema } from "@ai-realtor/shared";
import { sendTelegramMessage } from "@/lib/adapters/senders";
import { correlationContext } from "@/lib/correlation";
import { encryptDlqPayload } from "@/lib/dlq-crypto";
import { jsonError, jsonOk, requireAutomationSecret, validationError } from "@/lib/http";
import {
  failureDedupeKey,
  formatN8nFailureAlert,
  isAllowedN8nTarget,
  replayPayloadSha256,
  safeFailureSummary,
} from "@/lib/n8n-failure";
import { serviceClient } from "@/lib/supabase-server";

export async function POST(req: NextRequest) {
  const correlation = correlationContext(req);
  const secretError = requireAutomationSecret(req);
  if (secretError) return secretError;

  const parsed = n8nFailureSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error, correlation.correlationId);
  const input = parsed.data;

  if (input.correlation_id !== correlation.correlationId) {
    return jsonError(
      "correlation_id_mismatch",
      409,
      undefined,
      "Failure payload correlation_id must match x-correlation-id.",
      correlation.correlationId,
    );
  }
  if (!correlation.n8nExecutionId) {
    return jsonError(
      "n8n_execution_id_required",
      400,
      undefined,
      "x-n8n-execution-id is required for terminal failure callbacks.",
      correlation.correlationId,
    );
  }
  if (input.execution_id !== correlation.n8nExecutionId) {
    return jsonError(
      "n8n_execution_id_mismatch",
      409,
      undefined,
      "Failure payload execution_id must match x-n8n-execution-id.",
      correlation.correlationId,
    );
  }
  if (!isAllowedN8nTarget(input.target_path)) {
    return jsonError(
      "n8n_failure_target_not_allowed",
      422,
      undefined,
      "Only canonical AI Realtor API targets can be stored for replay.",
      correlation.correlationId,
    );
  }

  const ownerId = input.owner_id ?? process.env.SUPABASE_OWNER_USER_ID;
  if (!ownerId) {
    return jsonError(
      "owner_not_configured",
      503,
      undefined,
      "SUPABASE_OWNER_USER_ID is required for the n8n DLQ.",
      correlation.correlationId,
    );
  }

  let encryptedPayload;
  try {
    encryptedPayload = encryptDlqPayload(input.replay_payload);
  } catch (error) {
    return jsonError(
      "dlq_encryption_not_configured",
      503,
      undefined,
      error instanceof Error ? error.message : "DLQ encryption is unavailable.",
      correlation.correlationId,
    );
  }

  const sb = serviceClient();
  const now = new Date().toISOString();
  const dedupeKey = failureDedupeKey(input);
  const payloadSha = replayPayloadSha256(input.replay_payload);
  const row = {
    owner_id: ownerId,
    environment: input.environment,
    workflow_id: input.workflow_id,
    workflow_name: input.workflow_name,
    execution_id: input.execution_id,
    failed_node: input.failed_node,
    operation: input.operation,
    correlation_id: input.correlation_id,
    app_request_id: input.app_request_id ?? null,
    idempotency_key: input.idempotency_key ?? null,
    failure_class: input.failure_class,
    http_status: input.http_status ?? null,
    error_code: input.error_code ?? null,
    error_message_redacted: safeFailureSummary(input),
    attempt_count: input.attempt_count,
    payload_sha256: payloadSha,
    replay_payload_encrypted: encryptedPayload,
    dedupe_key: dedupeKey,
    status: "pending",
    first_seen_at: now,
    last_seen_at: now,
  };

  const inserted = await sb
    .from("automation_dead_letters")
    .insert(row)
    .select("id")
    .single();

  if (inserted.error) {
    if ((inserted.error as { code?: string }).code !== "23505") {
      return jsonError(
        "dlq_persist_failed",
        500,
        undefined,
        "Failed to persist terminal automation failure.",
        correlation.correlationId,
      );
    }

    const existing = await sb
      .from("automation_dead_letters")
      .select("id")
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    if (existing.error || !existing.data) {
      return jsonError(
        "dlq_dedupe_lookup_failed",
        500,
        undefined,
        "Failed to resolve the existing dead-letter record.",
        correlation.correlationId,
      );
    }

    const touched = await sb
      .from("automation_dead_letters")
      .update({
        last_seen_at: now,
        attempt_count: input.attempt_count,
        app_request_id: input.app_request_id ?? null,
      })
      .eq("id", existing.data.id);
    if (touched.error) {
      return jsonError(
        "dlq_dedupe_update_failed",
        500,
        undefined,
        "Failed to update the existing dead-letter record.",
        correlation.correlationId,
      );
    }

    return jsonOk(
      {
        dead_letter_id: existing.data.id,
        deduplicated: true,
        alert_status: "deduplicated",
      },
      202,
      correlation.correlationId,
    );
  }

  const deadLetterId = inserted.data.id;
  const alert = await sendTelegramMessage({
    text: formatN8nFailureAlert({
      environment: input.environment,
      workflowName: input.workflow_name,
      failedNode: input.failed_node,
      failureClass: input.failure_class,
      httpStatus: input.http_status ?? null,
      attemptCount: input.attempt_count,
      occurredAt: now,
      correlationId: input.correlation_id,
      executionId: input.execution_id,
      deadLetterId,
    }),
  });

  return jsonOk(
    {
      dead_letter_id: deadLetterId,
      deduplicated: false,
      alert_status: alert.ok ? "sent" : "failed",
    },
    202,
    correlation.correlationId,
  );
}
