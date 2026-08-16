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

export async function sendOwnerSummaryBoth(
  sb: SupabaseClient,
  summary: OwnerSummaryPayload,
  options: { idempotencyPrefix?: string | null } = {},
) {
  if (!options.idempotencyPrefix) {
    const telegram = await sendTelegramOwnerSummary(summary);
    const whatsapp = await sendWhatsAppOwnerSummary(summary);

    await Promise.all([
      persistOwnerSummaryDelivery(sb, summary, telegram),
      persistOwnerSummaryDelivery(sb, summary, whatsapp),
    ]);

    return { telegram, whatsapp };
  }

  const [telegram, whatsapp] = await Promise.all([
    sendOwnerSummaryOnce(
      sb,
      summary,
      "telegram",
      `${options.idempotencyPrefix}:telegram`,
      () => sendTelegramOwnerSummary(summary),
    ),
    sendOwnerSummaryOnce(
      sb,
      summary,
      "whatsapp",
      `${options.idempotencyPrefix}:whatsapp`,
      () => sendWhatsAppOwnerSummary(summary),
    ),
  ]);

  return { telegram, whatsapp };
}

function mapSenderResult(result: SenderResult) {
  if (result.ok) return "sent";
  if (result.code === "not_configured") return "not_configured";
  return "failed";
}

async function sendOwnerSummaryOnce(
  sb: SupabaseClient,
  summary: OwnerSummaryPayload,
  provider: "telegram" | "whatsapp",
  idempotencyKey: string,
  send: () => Promise<SenderResult>,
): Promise<SenderResult> {
  const claimed = await sb
    .from("outbound_messages")
    .insert({
      lead_id: summary.lead_id ?? null,
      channel: provider,
      recipient: null,
      message_text: summary.client_message,
      status: "pending",
      provider,
      idempotency_key: idempotencyKey,
      metadata_json: {
        owner_summary: summary,
        delivery_claim: true,
      },
    })
    .select("id, status, provider, provider_message_id, error_message")
    .single();

  if (claimed.error) {
    if ((claimed.error as { code?: string }).code !== "23505") {
      return {
        ok: false,
        provider,
        code: "send_failed",
        message: "Failed to claim owner-summary delivery.",
      };
    }

    const existing = await sb
      .from("outbound_messages")
      .select("id, status, provider, provider_message_id, error_message")
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (existing.error || !existing.data) {
      return {
        ok: false,
        provider,
        code: "send_failed",
        message: "Existing owner-summary delivery claim could not be loaded.",
      };
    }

    return senderResultFromExisting(existing.data, provider);
  }

  const result = await send();
  const saved = await sb
    .from("outbound_messages")
    .update({
      status: mapSenderResult(result),
      provider_message_id: result.ok ? result.message_id ?? null : null,
      error_message: result.ok ? null : result.message,
      metadata_json: {
        owner_summary: summary,
        delivery_claim: true,
        code: result.ok ? null : result.code,
      },
      sent_at: result.ok ? new Date().toISOString() : null,
    })
    .eq("id", claimed.data.id);

  if (saved.error) {
    return {
      ok: false,
      provider,
      code: "send_failed",
      message: "Provider call completed but delivery state could not be persisted; automatic resend is suppressed.",
    };
  }

  return result;
}

function senderResultFromExisting(
  row: {
    status: string;
    provider: string;
    provider_message_id: string | null;
    error_message: string | null;
  },
  provider: "telegram" | "whatsapp",
): SenderResult {
  if (row.status === "sent") {
    return {
      ok: true,
      provider,
      message_id: row.provider_message_id ?? undefined,
    };
  }
  if (row.status === "not_configured") {
    return {
      ok: false,
      provider,
      code: "not_configured",
      message: row.error_message ?? `${provider} not configured.`,
    };
  }
  if (row.status === "pending") {
    return {
      ok: false,
      provider,
      code: "send_failed",
      message: "A previous delivery claim is pending or its outcome is unknown; automatic resend is suppressed.",
    };
  }
  return {
    ok: false,
    provider,
    code: "send_failed",
    message: row.error_message ?? "The previous owner-summary delivery failed; automatic resend is suppressed.",
  };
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
