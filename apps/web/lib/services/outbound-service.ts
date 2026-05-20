import type { SupabaseClient } from "@supabase/supabase-js";
import type { OutboundMessageSend, OwnerSummaryPayload, SenderResult } from "@ai-realtor/shared";
import { sendTelegramMessage, sendTelegramOwnerSummary, sendWhatsAppMessage, sendWhatsAppOwnerSummary } from "@/lib/adapters/senders";

export async function sendOutboundMessage(sb: SupabaseClient, input: OutboundMessageSend) {
  const providerResult = input.channel === "telegram"
    ? await sendTelegramMessage({ text: input.message_text, recipient: input.recipient })
    : await sendWhatsAppMessage({ text: input.message_text, recipient: input.recipient });

  const status = mapSenderResult(providerResult);
  const saved = await sb
    .from("outbound_messages")
    .insert({
      lead_id: input.lead_id ?? null,
      channel: input.channel,
      recipient: input.recipient ?? null,
      message_text: input.message_text,
      status,
      provider: providerResult.provider,
      provider_message_id: providerResult.ok ? providerResult.message_id ?? null : null,
      error_message: providerResult.ok ? null : providerResult.message,
      metadata_json: { code: providerResult.ok ? null : providerResult.code },
      sent_at: providerResult.ok ? new Date().toISOString() : null,
    })
    .select()
    .single();

  return { providerResult, saved };
}

export async function sendOwnerSummaryBoth(sb: SupabaseClient, summary: OwnerSummaryPayload) {
  const telegram = await sendTelegramOwnerSummary(summary);
  const whatsapp = await sendWhatsAppOwnerSummary(summary);

  await Promise.all([
    persistOwnerSummaryDelivery(sb, summary, telegram),
    persistOwnerSummaryDelivery(sb, summary, whatsapp),
  ]);

  return { telegram, whatsapp };
}

function mapSenderResult(result: SenderResult) {
  if (result.ok) return "sent";
  if (result.code === "not_configured") return "not_configured";
  return "failed";
}

async function persistOwnerSummaryDelivery(sb: SupabaseClient, summary: OwnerSummaryPayload, result: SenderResult) {
  await sb.from("outbound_messages").insert({
    lead_id: summary.lead_id ?? null,
    channel: result.provider,
    recipient: null,
    message_text: summary.client_message,
    status: mapSenderResult(result),
    provider: result.provider,
    provider_message_id: result.ok ? result.message_id ?? null : null,
    error_message: result.ok ? null : result.message,
    metadata_json: { owner_summary: summary, code: result.ok ? null : result.code },
    sent_at: result.ok ? new Date().toISOString() : null,
  });
}
