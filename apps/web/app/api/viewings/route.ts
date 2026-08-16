import { NextRequest } from "next/server";
import { PILOT_PROPERTY_ID, viewingCreateSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { correlationContext } from "@/lib/correlation";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import {
  acquireIdempotency,
  completeIdempotency,
  failIdempotency,
  hashIdempotencyRequest,
  readIdempotencyKey,
  viewingCreateIdempotencyKey,
} from "@/lib/idempotency";
import { suggestViewingSlots } from "@/lib/schedule";
import { createViewing, listViewings } from "@/lib/services/viewing-service";
import { requireUserOrAutomation } from "@/lib/supabase-server";

export async function GET(req: NextRequest) {
  const correlation = correlationContext(req);
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;

  const propertyId =
    req.nextUrl.searchParams.get("property_id") ?? (auth.mode === "automation" ? PILOT_PROPERTY_ID : null);
  const suggest = req.nextUrl.searchParams.get("suggest");

  if (suggest === "1") {
    if (!propertyId) {
      return jsonError("property_id_required", 400, undefined, "property_id_required", correlation.correlationId);
    }
    const slots = await suggestViewingSlots(propertyId, 3, auth.sb);
    return jsonOk({ slots }, 200, correlation.correlationId);
  }

  const { data, error } = await listViewings(auth.sb, propertyId);
  if (error) {
    return jsonError("database_error", 500, error.message, "Failed to load viewings.", correlation.correlationId);
  }
  return jsonOk({ viewings: data ?? [] }, 200, correlation.correlationId);
}

export async function POST(req: NextRequest) {
  const correlation = correlationContext(req);
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;

  const parsed = viewingCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error, correlation.correlationId);

  let idempotency: { key: string; requestHash: string } | null = null;
  if (auth.mode === "automation") {
    const header = readIdempotencyKey(req);
    if (!header.ok) {
      return jsonError(header.code, 400, undefined, header.code, correlation.correlationId);
    }

    const expectedKey = viewingCreateIdempotencyKey(parsed.data.lead_id, parsed.data.scheduled_at);
    if (header.key !== expectedKey) {
      return jsonError(
        "idempotency_key_mismatch",
        409,
        { expected: expectedKey },
        "Viewing Idempotency-Key must match lead_id and scheduled_at.",
        correlation.correlationId,
      );
    }

    const requestHash = hashIdempotencyRequest("viewing.create", parsed.data);
    const acquired = await acquireIdempotency(auth.sb, {
      key: header.key,
      operation: "viewing.create",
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

  const { data, error } = await createViewing(auth.sb, parsed.data);
  if (error) {
    if (idempotency) {
      await failIdempotency(auth.sb, {
        ...idempotency,
        errorCode: "viewing_create_failed",
      });
    }
    return jsonError("viewing_create_failed", 422, error.message, "Failed to create viewing.", correlation.correlationId);
  }
  if (!data) {
    if (idempotency) {
      await failIdempotency(auth.sb, {
        ...idempotency,
        errorCode: "viewing_create_failed",
      });
    }
    return jsonError("viewing_create_failed", 422, undefined, "viewing_create_failed", correlation.correlationId);
  }

  const responseData = { viewing: data };
  if (idempotency) {
    const completion = await completeIdempotency(auth.sb, {
      ...idempotency,
      response: responseData,
      status: 201,
    });
    if (completion.error) {
      return jsonError(
        "idempotency_persist_failed",
        500,
        completion.error.message,
        "Viewing was created but the idempotency result could not be persisted.",
        correlation.correlationId,
      );
    }
  }

  await audit("viewing", data.id, "viewing.created", {
    lead_id: data.lead_id,
    scheduled_at: data.scheduled_at,
    owner_id: auth.mode === "owner" ? auth.user.id : null,
    actor: auth.mode,
    correlation_id: correlation.correlationId,
    n8n_execution_id: correlation.n8nExecutionId,
    idempotency_key: idempotency?.key ?? null,
  });

  return jsonOk(responseData, 201, correlation.correlationId);
}
