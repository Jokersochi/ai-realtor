import { leadPatchSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import { getLeadDetail, patchLead } from "@/lib/services/lead-service";
import { requireUser, requireUserForRequest } from "@/lib/supabase-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: RouteContext) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { id } = await params;

  const { leadResult, messagesResult, viewingsResult } = await getLeadDetail(auth.sb, id);
  if (leadResult.error) return jsonError("database_error", 500, leadResult.error.message, "Failed to load lead.");
  if (!leadResult.data) return jsonError("lead_not_found", 404, undefined, "Lead not found.");
  if (messagesResult.error) return jsonError("database_error", 500, messagesResult.error.message, "Failed to load messages.");
  if (viewingsResult.error) return jsonError("database_error", 500, viewingsResult.error.message, "Failed to load viewings.");

  return jsonOk({
    lead: leadResult.data,
    messages: messagesResult.data ?? [],
    viewings: viewingsResult.data ?? [],
  });
}

export async function PATCH(req: Request, { params }: RouteContext) {
  const auth = await requireUserForRequest(req);
  if (auth.response) return auth.response;
  const { id } = await params;

  const parsed = leadPatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  if (parsed.data.assigned_agent_id) {
    const { data: agent, error: agentError } = await auth.sb
      .from("agents")
      .select("id")
      .eq("id", parsed.data.assigned_agent_id)
      .maybeSingle();
    if (agentError) return jsonError("database_error", 500, agentError.message, "Failed to validate assigned agent.");
    if (!agent) return jsonError("invalid_agent", 400, undefined, "Assigned agent is not available to this owner.");
  }

  const { data, error } = await patchLead(auth.sb, id, parsed.data);
  if (error) return jsonError("database_error", 500, error.message, "Failed to update lead.");
  await audit("lead", id, "lead.updated", { fields: Object.keys(parsed.data), owner_id: auth.user.id });
  return jsonOk({ lead: data });
}
