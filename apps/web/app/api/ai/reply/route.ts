import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aiReplyRequestSchema, PILOT_PROPERTY_ID } from "@ai-realtor/shared";
import { generateReplyWithAdapter } from "@/lib/adapters/openai";
import { audit } from "@/lib/audit";
import { correlationContext } from "@/lib/correlation";
import { getClientIp, jsonError, jsonOk, validationError } from "@/lib/http";
import {
  acquireIdempotency,
  completeIdempotency,
  failIdempotency,
  hashIdempotencyRequest,
  readIdempotencyKey,
} from "@/lib/idempotency";
import { checkRateLimit } from "@/lib/rate-limit";
import { requireUserOrAutomation } from "@/lib/supabase-server";
import { suggestViewingSlots } from "@/lib/schedule";

export async function POST(req: NextRequest) {
  const correlation = correlationContext(req);
  const rate = await checkRateLimit(`ai-reply:${getClientIp(req)}`, 40, 60_000);
  if (!rate.ok) {
    return jsonError(
      "rate_limited",
      429,
      { retry_after: rate.retryAfter },
      "Too many AI reply requests.",
      correlation.correlationId,
    );
  }

  const parsed = aiReplyRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error, correlation.correlationId);

  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;
  const sb: SupabaseClient = auth.sb;
  const ownerId = auth.mode === "owner" ? auth.user.id : null;

  let idempotency: { key: string; requestHash: string } | null = null;
  if (auth.mode === "automation") {
    const header = readIdempotencyKey(req);
    if (!header.ok) return jsonError(header.code, 400, undefined, header.code, correlation.correlationId);

    const requestHash = hashIdempotencyRequest("ai.reply", parsed.data);
    const acquired = await acquireIdempotency(sb, {
      key: header.key,
      operation: "ai.reply",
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

  const failKey = async (errorCode: string) => {
    if (idempotency) await failIdempotency(sb, { ...idempotency, errorCode });
  };

  let lead = null;
  let property = parsed.data.property;

  if (parsed.data.lead_id) {
    const { data: leadData, error: leadError } = await sb
      .from("leads")
      .select("*")
      .eq("id", parsed.data.lead_id)
      .maybeSingle();
    if (leadError) {
      await failKey("database_error");
      return jsonError("database_error", 500, leadError.message, "Failed to load lead.", correlation.correlationId);
    }
    if (!leadData) {
      await failKey("lead_not_found");
      return jsonError("lead_not_found", 404, undefined, "Lead not found.", correlation.correlationId);
    }
    lead = leadData;
  }

  if (!property) {
    const propertyId = lead?.property_id ?? PILOT_PROPERTY_ID;
    const { data, error } = await sb.from("properties").select("*").eq("id", propertyId).maybeSingle();
    if (error) {
      await failKey("database_error");
      return jsonError("database_error", 500, error.message, "Failed to load property.", correlation.correlationId);
    }
    if (!data) {
      await failKey("property_not_found");
      return jsonError("property_not_found", 404, undefined, "Property not found.", correlation.correlationId);
    }
    property = data;
  }

  const slots = lead ? await suggestViewingSlots(lead.property_id, 3, sb).catch(() => []) : [];
  if (!property) {
    await failKey("property_not_found");
    return jsonError("property_not_found", 404, undefined, "Property not found.", correlation.correlationId);
  }

  const assignedAgentId = lead?.assigned_agent_id ?? property.assigned_agent_id ?? null;
  let agent = null;
  if (assignedAgentId) {
    const { data: agentData, error: agentError } = await sb
      .from("agents")
      .select("id, name, specialization, personality, status")
      .eq("id", assignedAgentId)
      .maybeSingle();
    if (agentError) {
      await failKey("database_error");
      return jsonError(
        "database_error",
        500,
        agentError.message,
        "Failed to load assigned agent.",
        correlation.correlationId,
      );
    }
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
    const inserted = await sb.from("lead_messages").insert({
      lead_id: lead.id,
      direction: "outbound",
      channel: lead.channel,
      message_text: result.reply,
      ai_generated: true,
      idempotency_key: idempotency?.key ?? null,
      metadata_json: {
        provider: result.provider,
        model: result.model ?? null,
        fallback_reason: result.fallback_reason ?? null,
        not_configured: result.not_configured,
        agent_id: agent?.id ?? null,
        agent_name: agent?.name ?? null,
        correlation_id: correlation.correlationId,
        n8n_execution_id: correlation.n8nExecutionId,
      },
    });
    if (inserted.error) {
      await failKey("lead_message_persist_failed");
      return jsonError(
        "database_error",
        500,
        inserted.error.message,
        "Failed to persist generated reply.",
        correlation.correlationId,
      );
    }
  }

  const responseData = {
    ...result,
    agent: agent
      ? { id: agent.id, name: agent.name, specialization: agent.specialization }
      : null,
  };

  if (idempotency) {
    const completion = await completeIdempotency(sb, {
      ...idempotency,
      response: responseData,
      status: 200,
    });
    if (completion.error) {
      return jsonError(
        "idempotency_persist_failed",
        500,
        completion.error.message,
        "Reply was generated but the idempotency result could not be persisted.",
        correlation.correlationId,
      );
    }
  }

  if (lead) {
    await audit("lead", lead.id, "ai.reply_generated", {
      provider: result.provider,
      model: result.model ?? null,
      fallback_reason: result.fallback_reason ?? null,
      not_configured: result.not_configured,
      agent_id: agent?.id ?? null,
      agent_name: agent?.name ?? null,
      owner_id: ownerId,
      correlation_id: correlation.correlationId,
      n8n_execution_id: correlation.n8nExecutionId,
      idempotency_key: idempotency?.key ?? null,
    });
  }

  return jsonOk(responseData, 200, correlation.correlationId);
}
