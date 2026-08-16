import { NextRequest } from "next/server";
import { viewingActionPayloadSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { correlationContext } from "@/lib/correlation";
import { jsonError, jsonOk, validationError } from "@/lib/http";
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

  const { data, error } = await cancelViewing(auth.sb, id);
  if (error) {
    return jsonError("database_error", 500, error.message, "Failed to cancel viewing.", correlation.correlationId);
  }

  await audit("viewing", id, "viewing.cancelled", {
    lead_id: data.lead_id,
    reason: parsed.data.reason ?? null,
    owner_id: auth.mode === "owner" ? auth.user.id : null,
    actor: auth.mode,
    correlation_id: correlation.correlationId,
    n8n_execution_id: correlation.n8nExecutionId,
  });
  return jsonOk({ viewing: data }, 200, correlation.correlationId);
}
