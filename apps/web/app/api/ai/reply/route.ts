import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aiReplyRequestSchema, PILOT_PROPERTY_ID } from "@ai-realtor/shared";
import { generateReplyWithAdapter } from "@/lib/adapters/openai";
import { audit } from "@/lib/audit";
import { getClientIp, jsonError, jsonOk, validationError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { requireUserOrAutomation } from "@/lib/supabase-server";
import { suggestViewingSlots } from "@/lib/schedule";

export async function POST(req: NextRequest) {
  const rate = await checkRateLimit(`ai-reply:${getClientIp(req)}`, 40, 60_000);
  if (!rate.ok) return jsonError("rate_limited", 429, { retry_after: rate.retryAfter }, "Too many AI reply requests.");

  const parsed = aiReplyRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;
  const sb: SupabaseClient = auth.sb;
  const ownerId = auth.mode === "owner" ? auth.user.id : null;

  let lead = null;
  let property = parsed.data.property;

  if (parsed.data.lead_id) {
    const { data: leadData, error: leadError } = await sb
      .from("leads")
      .select("*")
      .eq("id", parsed.data.lead_id)
      .maybeSingle();
    if (leadError) return jsonError("database_error", 500, leadError.message, "Failed to load lead.");
    if (!leadData) return jsonError("lead_not_found", 404, undefined, "Lead not found.");
    lead = leadData;
  }

  if (!property) {
    const propertyId = lead?.property_id ?? PILOT_PROPERTY_ID;
    const { data, error } = await sb.from("properties").select("*").eq("id", propertyId).maybeSingle();
    if (error) return jsonError("database_error", 500, error.message, "Failed to load property.");
    if (!data) return jsonError("property_not_found", 404, undefined, "Property not found.");
    property = data;
  }

  const slots = lead ? await suggestViewingSlots(lead.property_id, 3, sb).catch(() => []) : [];
  if (!property) return jsonError("property_not_found", 404, undefined, "Property not found.");

  const assignedAgentId = lead?.assigned_agent_id ?? property.assigned_agent_id ?? null;
  let agent = null;
  if (assignedAgentId) {
    const { data: agentData, error: agentError } = await sb
      .from("agents")
      .select("id, name, specialization, personality, status")
      .eq("id", assignedAgentId)
      .maybeSingle();
    if (agentError) return jsonError("database_error", 500, agentError.message, "Failed to load assigned agent.");
    agent = agentData;
  }

  const result = await generateReplyWithAdapter({
    message: parsed.data.message,
    hasPhone: parsed.data.has_phone || Boolean(lead?.phone),
    property,
    agent,
    slots,
  });

  if (lead) {
    await sb.from("lead_messages").insert({
      lead_id: lead.id,
      direction: "outbound",
      channel: lead.channel,
      message_text: result.reply,
      ai_generated: true,
      metadata_json: {
        provider: result.provider,
        model: result.model ?? null,
        fallback_reason: result.fallback_reason ?? null,
        not_configured: result.not_configured,
        agent_id: agent?.id ?? null,
        agent_name: agent?.name ?? null,
      },
    });
    await audit("lead", lead.id, "ai.reply_generated", {
      provider: result.provider,
      model: result.model ?? null,
      fallback_reason: result.fallback_reason ?? null,
      not_configured: result.not_configured,
      agent_id: agent?.id ?? null,
      agent_name: agent?.name ?? null,
      owner_id: ownerId,
    });
  }

  return jsonOk({
    ...result,
    agent: agent
      ? { id: agent.id, name: agent.name, specialization: agent.specialization }
      : null,
  });
}
