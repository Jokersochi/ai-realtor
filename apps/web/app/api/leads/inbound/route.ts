import { NextRequest } from "next/server";
import { leadInboundSchema, PILOT_PROPERTY_ID, type OwnerSummaryPayload } from "@ai-realtor/shared";
import { generateReplyWithAdapter, classifyLeadWithAdapter } from "@/lib/adapters/openai";
import { audit } from "@/lib/audit";
import { getClientIp, jsonError, jsonOk, requireAutomationSecret, validationError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { serviceClient } from "@/lib/supabase-server";
import { suggestViewingSlots } from "@/lib/schedule";
import { findExistingLead } from "@/lib/services/lead-service";
import { sendOwnerSummaryBoth } from "@/lib/services/outbound-service";
import { completeAiGeneration, startAiGeneration } from "@/lib/services/ai-generation-service";

export async function POST(req: NextRequest) {
  const secretError = requireAutomationSecret(req);
  if (secretError) return secretError;

  const rate = await checkRateLimit(`inbound:${getClientIp(req)}`, 120, 60_000);
  if (!rate.ok) return jsonError("rate_limited", 429, { retry_after: rate.retryAfter }, "Too many inbound requests.");

  const parsed = leadInboundSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const input = parsed.data;
  const sb = serviceClient();
  const propertyId = input.property_id ?? PILOT_PROPERTY_ID;

  const { data: property, error: propertyError } = await sb
    .from("properties")
    .select("*")
    .eq("id", propertyId)
    .maybeSingle();

  if (propertyError) return jsonError("database_error", 500, propertyError.message, "Failed to load property.");
  if (!property) return jsonError("property_not_found", 404, undefined, "Property not found.");

  const existingLead = await findExistingLead(sb, propertyId, input);
  if (existingLead.error) return jsonError("database_error", 500, existingLead.error.message, "Failed to find lead.");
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
    if (error) return jsonError("database_error", 500, error.message, "Failed to update lead.");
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
    if (error) return jsonError("database_error", 500, error.message, "Failed to create lead.");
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
      },
    }).catch(() => {});
  }

  await sb.from("lead_messages").insert({
    lead_id: lead.id,
    external_message_id: input.external_message_id ?? null,
    direction: "inbound",
    channel: input.channel,
    message_text: input.message,
    ai_generated: false,
    metadata_json: {
      classification: classificationResult.classification,
      ai_generation_id: classificationGenerationId,
    },
  });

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
      },
    }).catch(() => {});
  }

  await sb.from("lead_messages").insert({
    lead_id: lead.id,
    direction: "outbound",
    channel: input.channel,
    message_text: replyResult.reply,
    ai_generated: true,
    metadata_json: {
      provider: replyResult.provider,
      model: replyResult.model ?? null,
      fallback_reason: replyResult.fallback_reason ?? null,
      not_configured: replyResult.not_configured,
      ai_generation_id: replyGenerationId,
    },
  });

  await sb.from("outbound_messages").insert({
    lead_id: lead.id,
    channel: input.channel,
    recipient: input.external_id ?? input.phone ?? null,
    message_text: replyResult.reply,
    status: "not_configured",
    provider: input.channel,
    error_message: "Outbound channel not configured: no sender adapter connected for this inbound source.",
    metadata_json: {
      ai_provider: replyResult.provider,
      model: replyResult.model ?? null,
      fallback_reason: replyResult.fallback_reason ?? null,
      ai_generation_id: replyGenerationId,
    },
  });

  await audit("lead", lead.id, "lead.inbound_processed", {
    source: input.source,
    channel: input.channel,
    provider: classificationResult.provider,
    fallback_reason: classificationResult.fallback_reason ?? replyResult.fallback_reason ?? null,
    ai_not_configured: classificationResult.not_configured || replyResult.not_configured,
    classification_generation_id: classificationGenerationId,
    reply_generation_id: replyGenerationId,
    owner_id: property.owner_id ?? null,
  });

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
    owner_delivery = await sendOwnerSummaryBoth(sb, summary);
    await audit("lead", lead.id, "lead.escalated_to_owner", { owner_delivery, owner_id: property.owner_id ?? null });
  }

  return jsonOk({
    lead,
    classification: classificationResult.classification,
    reply: replyResult.reply,
    ai_generation_ids: {
      classification: classificationGenerationId,
      reply: replyGenerationId,
    },
    reply_delivery: "queued_not_configured",
    owner_delivery,
  }, 201);
}
