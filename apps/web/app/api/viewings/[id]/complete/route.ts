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
  viewingCompleteIdempotencyKey,
} from "@/lib/idempotency";
import { completeViewing } from "@/lib/services/viewing-service";
import { requireUserOrAutomation } from "@/lib/supabase-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const correlation = correlationContext(req);
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;
  const { id } = await params;

  const parsed = viewingActionPayloadSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return validationError(parsed.error, correlation.correlationId);

  const isNoShow = parsed.data.no_show === true;
  let idempotency: { key: string; requestHash: string } | null = null;

  if (auth.mode === "automation") {
    const header = readIdempotencyKey(req);
    if (!header.ok) return jsonError(header.code, 400, undefined, header.code, correlation.correlationId);

    const expectedKey = viewingCompleteIdempotencyKey(id, isNoShow);
    if (header.key !== expectedKey) {
      return jsonError(
        "idempotency_key_mismatch",
        409,
        { expected: expectedKey },
        "Viewing completion Idempotency-Key must match viewing_id and no_show.",
        correlation.correlationId,
      );
    }

    const requestHash = hashIdempotencyRequest("viewing.complete", { viewing_id: id, no_show: isNoShow });
    const acquired = await acquireIdempotency(auth.sb, {
      key: header.key,
      operation: "viewing.complete",
      requestHash,
    });

    if (acquired.state === "cached") {
      return jsonOk(acquired.response, acquired.status, correlation.correlationId);
    }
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

  const result = await completeViewing(auth.sb, id, isNoShow);
  if (result.error) {
    const status = result.error.message === "viewing_terminal_state_conflict" ? 409 : 500;
    const code = status === 409 ? "viewing_terminal_state_conflict" : "database_error";
    if (idempotency) await failIdempotency(auth.sb, { ...idempotency, errorCode: code });
    return jsonError(code, status, result.error.message, "Failed to complete viewing.", correlation.correlationId);
  }

  const responseData = { viewing: result.data, no_show_count: result.no_show_count };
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
        "Viewing completed but the idempotency result could not be persisted.",
        correlation.correlationId,
      );
    }
  }

  await audit("viewing", id, isNoShow ? "viewing.no_show" : "viewing.completed", {
    lead_id: result.data.lead_id,
    no_show_count: result.no_show_count,
    owner_id: auth.mode === "owner" ? auth.user.id : null,
    actor: auth.mode,
    correlation_id: correlation.correlationId,
    n8n_execution_id: correlation.n8nExecutionId,
    idempotency_key: idempotency?.key ?? null,
  });

  return jsonOk(responseData, 200, correlation.correlationId);
}
