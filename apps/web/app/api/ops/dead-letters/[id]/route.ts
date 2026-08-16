import { NextRequest } from "next/server";
import { deadLetterStatusSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { correlationContext } from "@/lib/correlation";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import { requireUserForRequest, serviceClient } from "@/lib/supabase-server";

const statusUpdateSchema = deadLetterStatusSchema.exclude(["pending"]).or(deadLetterStatusSchema.extract(["pending"]));

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const correlation = correlationContext(req);
  const auth = await requireUserForRequest(req);
  if (auth.response) return auth.response;
  const { id } = await params;

  const body = await req.json().catch(() => null);
  const parsed = statusUpdateSchema.safeParse(body?.status);
  if (!parsed.success) return validationError(parsed.error, correlation.correlationId);
  const nextStatus = parsed.data;

  const sb = serviceClient();
  const existing = await sb
    .from("automation_dead_letters")
    .select("id, owner_id, status, replay_count")
    .eq("id", id)
    .maybeSingle();

  if (existing.error) {
    return jsonError("database_error", 500, undefined, "Failed to load dead-letter record.", correlation.correlationId);
  }
  if (!existing.data || existing.data.owner_id !== auth.user.id) {
    return jsonError("dead_letter_not_found", 404, undefined, "Dead-letter record not found.", correlation.correlationId);
  }

  const currentStatus = existing.data.status as "pending" | "replaying" | "resolved" | "discarded";
  if (currentStatus === nextStatus) {
    return jsonOk({ dead_letter: existing.data, changed: false }, 200, correlation.correlationId);
  }
  if (!isAllowedTransition(currentStatus, nextStatus)) {
    return jsonError(
      "dead_letter_transition_conflict",
      409,
      { from: currentStatus, to: nextStatus },
      "Dead-letter status transition is not allowed.",
      correlation.correlationId,
    );
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: nextStatus };
  if (nextStatus === "replaying") {
    patch.replay_count = (existing.data.replay_count ?? 0) + 1;
    patch.last_replay_at = now;
    patch.resolved_at = null;
  }
  if (nextStatus === "resolved" || nextStatus === "discarded") {
    patch.resolved_at = now;
  }
  if (nextStatus === "pending") {
    patch.resolved_at = null;
  }

  const updated = await sb
    .from("automation_dead_letters")
    .update(patch)
    .eq("id", id)
    .eq("status", currentStatus)
    .select("id, owner_id, status, replay_count, last_replay_at, resolved_at, correlation_id, execution_id")
    .maybeSingle();

  if (updated.error) {
    return jsonError("database_error", 500, undefined, "Failed to update dead-letter record.", correlation.correlationId);
  }
  if (!updated.data) {
    return jsonError(
      "dead_letter_concurrent_update",
      409,
      undefined,
      "Dead-letter status changed concurrently; reload before retrying.",
      correlation.correlationId,
    );
  }

  await audit("automation_dead_letter", id, `dead_letter.${nextStatus}`, {
    owner_id: auth.user.id,
    previous_status: currentStatus,
    status: nextStatus,
    replay_count: updated.data.replay_count,
    correlation_id: updated.data.correlation_id,
    n8n_execution_id: updated.data.execution_id,
  });

  return jsonOk({ dead_letter: updated.data, changed: true }, 200, correlation.correlationId);
}

function isAllowedTransition(
  from: "pending" | "replaying" | "resolved" | "discarded",
  to: "pending" | "replaying" | "resolved" | "discarded",
) {
  if (from === "pending") return to === "replaying" || to === "discarded";
  if (from === "replaying") return to === "pending" || to === "resolved" || to === "discarded";
  return false;
}
