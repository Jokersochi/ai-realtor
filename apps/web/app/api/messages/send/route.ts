import { NextRequest } from "next/server";
import { outboundMessageSendSchema } from "@ai-realtor/shared";
import { audit } from "@/lib/audit";
import { jsonError, jsonOk, validationError } from "@/lib/http";
import { sendOutboundMessage } from "@/lib/services/outbound-service";
import { requireUserOrAutomation, serviceClient } from "@/lib/supabase-server";

export async function POST(req: NextRequest) {
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;

  const parsed = outboundMessageSendSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  if (auth.mode === "owner" && parsed.data.lead_id) {
    const { data, error } = await auth.sb.from("leads").select("id").eq("id", parsed.data.lead_id).maybeSingle();
    if (error) return jsonError("database_error", 500, error.message, "Failed to authorize lead.");
    if (!data) return jsonError("lead_not_found", 404, undefined, "Lead not found for this owner.");
  }

  const { providerResult, saved } = await sendOutboundMessage(serviceClient(), parsed.data);
  if (saved.error) return jsonError("database_error", 500, saved.error.message, "Failed to persist outbound message.");

  await audit("outbound_message", saved.data.id, "outbound.sent_or_queued", {
    status: saved.data.status,
    provider: providerResult.provider,
    owner_id: auth.mode === "owner" ? auth.user.id : null,
    actor: auth.mode,
  });

  return jsonOk({ outbound_message: saved.data, provider_result: providerResult }, providerResult.ok ? 201 : 202);
}
