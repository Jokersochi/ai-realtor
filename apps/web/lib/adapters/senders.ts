import type { OwnerSummaryPayload, SenderResult } from "@ai-realtor/shared";

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_RETRIES = 2;

export async function sendTelegramOwnerSummary(summary: OwnerSummaryPayload): Promise<SenderResult> {
  return sendTelegramMessage({ text: formatOwnerSummary(summary) });
}

export async function sendTelegramMessage(input: { text: string; recipient?: string | null }): Promise<SenderResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = input.recipient ?? process.env.TELEGRAM_OWNER_CHAT_ID;

  if (!token || !chatId) {
    return {
      ok: false,
      provider: "telegram",
      code: "not_configured",
      message: "Telegram not configured: set TELEGRAM_BOT_TOKEN and TELEGRAM_OWNER_CHAT_ID env vars.",
    };
  }

  return retry(async () => {
    const response = await fetchWithTimeout(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: input.text,
        disable_web_page_preview: true,
      }),
    });

    if (!response.ok) {
      return { ok: false, provider: "telegram", code: "send_failed", message: await response.text() } as SenderResult;
    }

    const data = (await response.json()) as { result?: { message_id?: number } };
    return { ok: true, provider: "telegram", message_id: data.result?.message_id?.toString() } as SenderResult;
  });
}

export async function sendWhatsAppOwnerSummary(summary: OwnerSummaryPayload): Promise<SenderResult> {
  return sendWhatsAppMessage({ text: formatOwnerSummary(summary) });
}

export async function sendWhatsAppMessage(_input: { text: string; recipient?: string | null }): Promise<SenderResult> {
  const provider = process.env.WHATSAPP_PROVIDER;

  if (!provider || provider === "stub") {
    return {
      ok: false,
      provider: "whatsapp",
      code: "not_configured",
      message: "WhatsApp not configured: set WHATSAPP_PROVIDER and WhatsApp Business credentials.",
    };
  }

  return {
    ok: false,
    provider: "whatsapp",
    code: "not_configured",
    message: "WhatsApp provider selected but adapter not implemented yet.",
  };
}

export async function sendReminder(input: { channel: "telegram" | "whatsapp"; text: string; recipient?: string | null }): Promise<SenderResult> {
  return input.channel === "telegram"
    ? sendTelegramMessage({ text: input.text, recipient: input.recipient })
    : sendWhatsAppMessage({ text: input.text, recipient: input.recipient });
}

export function formatOwnerSummary(summary: OwnerSummaryPayload): string {
  return [
    `AI Realtor: ${summary.urgency.toUpperCase()}`,
    `Клиент: ${summary.client_message}`,
    `Температура: ${summary.temperature}`,
    `Статус: ${summary.status}`,
    `AI сделал: ${summary.ai_actions.join("; ") || "нет действий"}`,
    `Владельцу: ${summary.owner_next_action}`,
  ].join("\n");
}

async function retry(operation: () => Promise<SenderResult>, attempts = DEFAULT_RETRIES): Promise<SenderResult> {
  let last: SenderResult = { ok: false, provider: "telegram", code: "send_failed", message: "Unknown sender failure." };
  for (let attempt = 0; attempt <= attempts; attempt += 1) {
    const result = await operation().catch((error): SenderResult => ({
      ok: false,
      provider: "telegram",
      code: "send_failed",
      message: error instanceof Error ? error.message : String(error),
    }));
    last = result;
    if (result.ok) return result;
    if (result.code === "not_configured") return result;
    await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
  }
  return last;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}
