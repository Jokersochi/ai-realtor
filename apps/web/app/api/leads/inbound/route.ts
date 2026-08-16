import { NextRequest } from "next/server";
import { leadInboundSchema, PILOT_PROPERTY_ID, type OwnerSummaryPayload } from "@ai-realtor/shared";
import { generateReplyWithAdapter, classifyLeadWithAdapter } from "@/lib/adapters/openai";
import { audit } from "@/lib/audit";
import { correlationContext } from "@/lib/correlation";
import { getClientIp, jsonError, jsonOk, requireAutomationSecret, validationError } from "@/lib/http";
import {
  acquireIdempotency,
  completeIdempotency,
  failIdempotency,
  hashIdempotencyRequest,
  readIdempotencyKey,
} from "@/lib/idempotency";
import { checkRateLimit } from "@/lib/rate-limit";
import { serviceClient } from "@/lib/supabase-server";
import { suggestViewingSlots } from "@/lib/schedule";
import { findExistingLead } from "@/lib/services/lead-service";
import { sendOwnerSummaryBoth } from "@/lib/services/outbound-service";
import { completeAiGeneration, startAiGeneration } from "@/lib/services/ai-generation-service";

export async function POST(req: NextRequest) {
  const correlation = correlationContext(req);
  const secretError = requireAutomationSecret(req);
  if (secretError) return secretError;

  const rate = await checkRateLimit(`inbound:${getClientIp(req)}`, 120, 60_000);
  if (!rate.ok) {
    return jsonError(
      "rate_limited",
      429,
      { retry_after: rate.retryAfter },
      "Too many inbound requests.",
      correlation.correlationId,
    );
  }

  const parsed = leadInboundSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error, correlation.correlationId);

  const input = parsed.data;
  const sb = serviceClient();
  const propertyId = input.property_id ?? PILOT_PROPERTY_ID;

  if (!input.external_message_id) {
    return jsonError(
      "stable_external_message_id_required",
      422,
      undefined,
      "Automation inbound events require a stable external_message_id before retry can be safe.",
      correlation.correlationId,
    );
  }

  const expectedKey = `inbound:${propertyId}:${input.source}:${input.external_message_id}`;
  const header = readIdempotencyKey(req);
  if (!header.ok) return jsonError(header.code, 400, undefined, header.code, correlation.correlationId);
  if (header.key !== expectedKey) {
    return jsonError(
      "idempotency_key_mismatch",
      409,
      { expected: expectedKey },
      "Inbound Idempotency-Key must match property, source and external_message_id.",
      correlation.correlationId,
    );
  }

  const { data: property, error: propertyError } = await sb
    .from("properties")
    .select("*")
    .eq("id", propertyId)
    .maybeSingle();

  if (propertyError) {
    return jsonError("database_error", 500, propertyError.message, "Failed to load property.", correlation.correlationId);
  }
  if (!property) {
    return jsonError("property_not_found", 404, undefined, "Property not found.", correlation.correlationId);
  }

  const requestHash = hashIdempotencyRequest("inbound", input);
  const acquired = await acquireIdempotency(sb, {
    key: header.key,
    operation: "inbound",
    requestHash,
    ownerId: property.owner_id ?? null,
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
      "An identical inbound event is already being processed.",
      correlation.correlationId,
    );
  }
  const idempotency = { key: acquired.key, requestHash: acquired.requestHash };
  const failKey = async (errorCode: string) => {
    await failIdempotency(sb, { ...idempotency, errorCode });
  };

  const existingLead = await findExistingLead(sb, propertyId, input);
  if (existingLead.error) {
    await failKey("database_error");
    return jsonError("database_error", 500, existingLead.error.message, "Failed to find lead.", correlation.correlationId);
  }
  let lead = existingLead.data;

  let classificationGenerationId: string | null = null;
  try {
    classificationGenerationId = await startAiGeneration(sb, {
      generationType: "classification",
      leadId: lead?.id ?? null,
      propertyId,
      ownerId: property.owner_id ?? null,
      model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
      promptJson: {
        message: input.message,
        has_phone: Boolean(input.phone || lead?.phone),
        property_context: property.passport_json,
        correlation_id: correlation.correlationId,
      },
    });
  } catch {
    classificationGenerationId = null;
  }

  const classificationResult = await classifyLeadWithAdapter({
    message: input.message,
    hasPhone: Boolean(input.phone || lead?.phone),
    propertyContext: property.passport_json,
  });

  if (lead) {
    const { data, error } = await sb
      .from("leads")
      .update({
        name: input.name ?? lead.name,
        phone: input.phone ?? lead.phone,
        channel: input.channel,
        temperature: classificationResult.classification.temperature,
        status: classificationResult.classification.status,
        escalated_to_owner: lead.escalated_to_owner || classificationResult.classification.should_escalate_to_owner,
        last_message_at: new Date().toISOString(),
      })
      .eq("id", lead.id)
      .select()
      .single();
    if (error) {
      await failKey("database_error");
      return jsonError("database_error", 500, error.message, "Failed to update lead.", correlation.correlationId);
    }
    lead = data;
  } else {
    const { data, error } = await sb
      .from("leads")
      .insert({
        property_id: propertyId,
        external_id: input.external_id ?? null,
        source: input.source,
        name: input.name ?? null,
        phone: input.phone ?? null,
        channel: input.channel,
        first_message: input.message,
        temperature: classificationResult.classification.temperature,
        status: classificationResult.classification.status,
        escalated_to_owner: classificationResult.classification.should_escalate_to_owner,
        last_message_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (error) {
      await failKey("database_error");
      return jsonError("database_error", 500, error.message, "Failed to create lead.", correlation.correlationId);
    }
    lead = data;
  }

  if (classificationGenerationId) {
    await completeAiGeneration(sb, {
      id: classificationGenerationId,
      leadId: lead.id,
      propertyId,
      ownerId: property.owner_id ?? null,
      provider: classificationResult.provider,
      model: classificationResult.model ?? null,
      status: classificationResult.provider === "openai" ? "success" : "fallback",
      fallbackReason: classificationResult.fallback_reason ?? null,
      tokenUsageJson: classificationResult.token_usage ?? null,
      resultJson: {
        classification: classificationResult.classification,
        not_configured: classificationResult.not_configured,
        correlation_id: correlation.correlationId,
      },
    }).catch(() => {});
  }

  const inboundMessage = await sb.from("lead_messages").upsert({
    lead_id: lead.id,
    external_message_id: input.external_message_id,
    direction: "inbound",
    channel: input.channel,
    message_text: input.message,
    ai_generated: false,
    idempotency_key: `${header.key}:message:inbound`,
    metadata_json: {
      classification: classificationResult.classification,
      ai_generation_id: classificationGenerationId,
      correlation_id: correlation.correlationId,
      n8n_execution_id: correlation.n8nExecutionId,
    },
  }, { onConflict: "idempotency_key", ignoreDuplicates: true });
  if (inboundMessage.error) {
    await failKey("lead_message_persist_failed");
    return jsonError(
      "database_error",
      500,
      inboundMessage.error.message,
      "Failed to persist inbound message.",
      correlation.correlationId,
    );
  }

  const slots = classificationResult.classification.status === "viewing_requested"
    ? await suggestViewingSlots(propertyId, 3, sb)
    : [];

  let replyGenerationId: string | null = null;
  try {
    replyGenerationId = await startAiGeneration(sb, {
      generationType: "reply",
      leadId: lead.id,
      propertyId,
      ownerId: property.owner_id ?? null,
      model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
      promptJson: {
        message: input.message,
        has_phone: Boolean(lead.phone),
        property: {
          title: property.title,
          price_listing: property.price_listing,
          price_floor: property.price_floor,
          passport_json: property.passport_json,
        },
        slots,
        correlation_id: correlation.correlationId,
      },
    });
  } catch {
    replyGenerationId = null;
  }

  const replyResult = await generateReplyWithAdapter({
    message: input.message,
    hasPhone: Boolean(lead.phone),
    property,
    slots,
  });

  if (replyGenerationId) {
    await completeAiGeneration(sb, {
      id: replyGenerationId,
      leadId: lead.id,
      propertyId,
      ownerId: property.owner_id ?? null,
      provider: replyResult.provider,
      model: replyResult.model ?? null,
      status: replyResult.provider === "openai" ? "success" : "fallback",
      fallbackReason: replyResult.fallback_reason ?? null,
      tokenUsageJson: replyResult.token_usage ?? null,
      resultJson: {
        reply: replyResult.reply,
        not_configured: replyResult.not_configured,
        correlation_id: correlation.correlationId,
      },
    }).catch(() => {});
  }

  const replyMessage = await sb.from("lead_messages").upsert({
    lead_id: lead.id,
    direction: "outbound",
    channel: input.channel,
    message_text: replyResult.reply,
    ai_generated: true,
    idempotency_key: `${header.key}:message:reply`,
    metadata_json: {
      provider: replyResult.provider,
      model: replyResult.model ?? null,
      fallback_reason: replyResult.fallback_reason ?? null,
      not_configured: replyResult.not_configured,
      ai_generation_id: replyGenerationId,
      correlation_id: correlation.correlationId,
      n8n_execution_id: correlation.n8nExecutionId,
    },
  }, { onConflict: "idempotency_key", ignoreDuplicates: true });
  if (replyMessage.error) {
    await failKey("reply_message_persist_failed");
    return jsonError(
      "database_error",
      500,
      replyMessage.error.message,
      "Failed to persist generated reply.",
      correlation.correlationId,
    );
  }

  const outboundRecord = await sb.from("outbound_messages").upsert({
    lead_id: lead.id,
    channel: input.channel,
    recipient: input.external_id ?? input.phone ?? null,
    message_text: replyResult.reply,
    status: "not_configured",
    provider: input.channel,
    error_message: "Outbound channel not configured: no sender adapter connected for this inbound source.",
    idempotency_key: `${header.key}:delivery:reply`,
    metadata_json: {
      ai_provider: replyResult.provider,
      model: replyResult.model ?? null,
      fallback_reason: replyResult.fallback_reason ?? null,
      ai_generation_id: replyGenerationId,
      correlation_id: correlation.correlationId,
      n8n_execution_id: correlation.n8nExecutionId,
    },
  }, { onConflict: "idempotency_key", ignoreDuplicates: true });
  if (outboundRecord.error) {
    await failKey("outbound_message_persist_failed");
    return jsonError(
      "database_error",
      500,
      outboundRecord.error.message,
      "Failed to persist outbound delivery record.",
      correlation.correlationId,
    );
  }

  let owner_delivery = null;
  if (classificationResult.classification.should_escalate_to_owner) {
    const summary: OwnerSummaryPayload = {
      lead_id: lead.id,
      property_id: propertyId,
      client_message: input.message,
      temperature: classificationResult.classification.temperature,
      status: classificationResult.classification.status,
      ai_actions: [lead.phone ? "ответил и предложил следующий шаг" : "ответил и запросил телефон"],
      owner_next_action: "Проверить горячий лид и быть готовым подтвердить показ или документы.",
      urgency: "high",
    };
    owner_delivery = await sendOwnerSummaryBoth(sb, summary, {
      idempotencyPrefix: `${header.key}:owner-escalation`,
    });
  }

  const responseData = {
    lead,
    classification: classificationResult.classification,
    reply: replyResult.reply,
    ai_generation_ids: {
      classification: classificationGenerationId,
      reply: replyGenerationId,
    },
    reply_delivery: "queued_not_configured",
    owner_delivery,
  };

  const completion = await completeIdempotency(sb, {
    ...idempotency,
    response: responseData,
    status: 201,
  });
  if (completion.error) {
    return jsonError(
      "idempotency_persist_failed",
      500,
      completion.error.message,
      "Inbound event was processed but the idempotency result could not be persisted.",
      correlation.correlationId,
    );
  }

  await audit("lead", lead.id, "lead.inbound_processed", {
    source: input.source,
    channel: input.channel,
    provider: classificationResult.provider,
    fallback_reason: classificationResult.fallback_reason ?? replyResult.fallback_reason ?? null,
    ai_not_configured: classificationResult.not_configured || replyResult.not_configured,
    classification_generation_id: classificationGenerationId,
    reply_generation_id: replyGenerationId,
    owner_id: property.owner_id ?? null,
    correlation_id: correlation.correlationId,
    n8n_execution_id: correlation.n8nExecutionId,
    idempotency_key: header.key,
  });

  if (classificationResult.classification.should_escalate_to_owner) {
    await audit("lead", lead.id, "lead.escalated_to_owner", {
      owner_delivery,
      owner_id: property.owner_id ?? null,
      correlation_id: correlation.correlationId,
      n8n_execution_id: correlation.n8nExecutionId,
      idempotency_key: header.key,
    });
  }

  return jsonOk(responseData, 201, correlation.correlationId);
}
