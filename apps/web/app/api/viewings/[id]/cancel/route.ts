import { NextRequest } from "next/server";
import { viewingActionPayloadSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { correlationContext } from "@/lib/correlation";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import {
  acquireIdempotency,
  completeIdempotency,
  failIdempotency,
  hashIdempotencyRequest,
  readIdempotencyKey,
  viewingCancelIdempotencyKey,
} from "@/lib/idempotency";
import { cancelViewing } from "@/lib/services/viewing-service";
import { requireUserOrAutomation } from "@/lib/supabase-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const correlation = correlationContext(req);
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;
  const { id } = await params;

  const parsed = viewingActionPayloadSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return validationError(parsed.error, correlation.correlationId);

  let idempotency: { key: string; requestHash: string } | null = null;
  if (auth.mode === "automation") {
    const header = readIdempotencyKey(req);
    if (!header.ok) return jsonError(header.code, 400, undefined, header.code, correlation.correlationId);

    const expectedKey = viewingCancelIdempotencyKey(id);
    if (header.key !== expectedKey) {
      return jsonError(
        "idempotency_key_mismatch",
        409,
        { expected: expectedKey },
        "Viewing cancellation Idempotency-Key must match viewing_id.",
        correlation.correlationId,
      );
    }

    const requestHash = hashIdempotencyRequest("viewing.cancel", {
      viewing_id: id,
      reason: parsed.data.reason ?? null,
    });
    const acquired = await acquireIdempotency(auth.sb, {
      key: header.key,
      operation: "viewing.cancel",
      requestHash,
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
    idempotency = { key: acquired.key, requestHash: acquired.requestHash };
  }

  const { data, error } = await cancelViewing(auth.sb, id);
  if (error) {
    if (idempotency) await failIdempotency(auth.sb, { ...idempotency, errorCode: "database_error" });
    return jsonError("database_error", 500, error.message, "Failed to cancel viewing.", correlation.correlationId);
  }

  const responseData = { viewing: data };
  if (idempotency) {
    const completion = await completeIdempotency(auth.sb, {
      ...idempotency,
      response: responseData,
      status: 200,
    });
    if (completion.error) {
      return jsonError(
        "idempotency_persist_failed",
        500,
        completion.error.message,
        "Viewing cancelled but the idempotency result could not be persisted.",
        correlation.correlationId,
      );
    }
  }

  await audit("viewing", id, "viewing.cancelled", {
    lead_id: data.lead_id,
    reason: parsed.data.reason ?? null,
    owner_id: auth.mode === "owner" ? auth.user.id : null,
    actor: auth.mode,
    correlation_id: correlation.correlationId,
    n8n_execution_id: correlation.n8nExecutionId,
    idempotency_key: idempotency?.key ?? null,
  });
  return jsonOk(responseData, 200, correlation.correlationId);
}
