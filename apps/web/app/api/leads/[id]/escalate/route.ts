import { type OwnerSummaryPayload } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { jsonError, jsonOk } from "@/lib/http";
import { getLeadDetail } from "@/lib/services/lead-service";
import { sendOwnerSummaryBoth } from "@/lib/services/outbound-service";
import { requireUserForRequest } from "@/lib/supabase-server";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: RouteContext) {
  const auth = await requireUserForRequest(req);
  if (auth.response) return auth.response;
  const { id } = await params;

  const { leadResult, messagesResult } = await getLeadDetail(auth.sb, id);
  if (leadResult.error) return jsonError("database_error", 500, leadResult.error.message, "Failed to load lead.");
  if (!leadResult.data) return jsonError("lead_not_found", 404, undefined, "Lead not found.");

  const lastInbound = (messagesResult.data ?? [])
    .filter((message) => message.direction === "inbound")
    .at(-1);

  const summary: OwnerSummaryPayload = {
    lead_id: leadResult.data.id,
    property_id: leadResult.data.property_id,
    client_message: lastInbound?.message_text ?? leadResult.data.first_message ?? "Без последнего сообщения",
    temperature: leadResult.data.temperature,
    status: "escalated",
    ai_actions: ["владелец запросил ручную эскалацию"],
    owner_next_action: "Связаться с клиентом и принять решение по следующему шагу.",
    urgency: leadResult.data.temperature === "hot" ? "high" : "medium",
  };

  const delivery = await sendOwnerSummaryBoth(auth.sb, summary);
  const { data, error } = await auth.sb
    .from("leads")
    .update({ status: "escalated", escalated_to_owner: true })
    .eq("id", id)
    .select()
    .single();

  if (error) return jsonError("database_error", 500, error.message, "Failed to update lead escalation.");

  await audit("lead", id, "lead.escalated_manual", { delivery, owner_id: auth.user.id });
  return jsonOk({ lead: data, delivery });
}
