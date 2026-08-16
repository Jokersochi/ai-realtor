import { NextRequest } from "next/server";
import { viewingActionPayloadSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { correlationContext } from "@/lib/correlation";
import { jsonError, jsonOk, validationError } from "@/lib/http";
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
  const result = await completeViewing(auth.sb, id, isNoShow);
  if (result.error) {
    const status = result.error.message === "viewing_terminal_state_conflict" ? 409 : 500;
    const code = status === 409 ? "viewing_terminal_state_conflict" : "database_error";
    return jsonError(code, status, result.error.message, "Failed to complete viewing.", correlation.correlationId);
  }

  await audit("viewing", id, isNoShow ? "viewing.no_show" : "viewing.completed", {
    lead_id: result.data.lead_id,
    no_show_count: result.no_show_count,
    owner_id: auth.mode === "owner" ? auth.user.id : null,
    actor: auth.mode,
    correlation_id: correlation.correlationId,
    n8n_execution_id: correlation.n8nExecutionId,
  });

  return jsonOk({ viewing: result.data, no_show_count: result.no_show_count }, 200, correlation.correlationId);
}
