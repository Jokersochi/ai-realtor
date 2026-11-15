import {
  aiClassificationResultSchema,
  assertNoPriceBelowFloor,
  classifyByRules,
  formatRub,
  PILOT_PROPERTY_PASSPORT,
  type Agent,
  type AiClassificationResult,
  type Property,
} from "@ai-realtor/shared";

type ClassificationAdapterResult = {
  classification: AiClassificationResult;
  provider: "openai" | "rules";
  not_configured: boolean;
  model?: string;
  fallback_reason?: string;
  token_usage?: Record<string, unknown>;
};

type ReplyAdapterResult = {
  reply: string;
  provider: "openai" | "rules";
  not_configured: boolean;
  model?: string;
  fallback_reason?: string;
  token_usage?: Record<string, unknown>;
};

type ReplyInput = {
  message: string;
  hasPhone: boolean;
  property: Pick<Property, "title" | "price_listing" | "price_floor" | "passport_json">;
  agent?: Pick<Agent, "name" | "specialization" | "personality"> | null;
  slots?: { scheduled_at: string; ends_at: string }[];
  forceRules?: boolean;
};

export async function classifyLeadWithAdapter(input: {
  message: string;
  hasPhone: boolean;
  propertyContext?: Record<string, unknown>;
  forceRules?: boolean;
}): Promise<ClassificationAdapterResult> {
  const fallback = classifyByRules(input.message, input.hasPhone);
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

  if (input.forceRules) {
    return { classification: fallback, provider: "rules", not_configured: false, model, fallback_reason: "ai_budget_exhausted" };
  }

  if (!apiKey) {
    return { classification: fallback, provider: "rules", not_configured: true, fallback_reason: "openai_not_configured" };
  }

  try {
    const response = await fetchWithTimeout("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        input: [
          {
            role: "system",
            content: "Classify Russian real-estate buyer messages. Return only strict JSON matching the requested schema.",
          },
          {
            role: "user",
            content: JSON.stringify({
              message: input.message,
              has_phone: input.hasPhone,
              property_context: input.propertyContext ?? {},
              rules: {
                hot: "viewing intent, docs, booking/deposit, fast close, today/tomorrow viewing, phone plus next step",
                not_hot: "actuality only, expensive/discount only, general question without action",
              },
              output_schema: {
                temperature: "cold|warm|hot",
                status: "new|in_conversation|awaiting_phone|viewing_requested|escalated",
                should_escalate_to_owner: true,
                reasons: ["string"],
              },
            }),
          },
        ],
      }),
    });

    if (!response.ok) {
      return { classification: fallback, provider: "rules", not_configured: false, model, fallback_reason: `openai_http_${response.status}` };
    }

    const data = (await response.json()) as { output_text?: string; output?: Array<{ content?: Array<{ text?: string }> }>; usage?: Record<string, unknown> };
    const replyText = data.output_text ?? data.output?.[0]?.content?.[0]?.text ?? "";
    const parsedJson = parseStrictJson(replyText);
    const parsed = aiClassificationResultSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return { classification: fallback, provider: "rules", not_configured: false, model, fallback_reason: "openai_invalid_json" };
    }

    return { classification: parsed.data, provider: "openai", not_configured: false, model, token_usage: data.usage };
  } catch (error) {
    return {
      classification: fallback,
      provider: "rules",
      not_configured: false,
      model,
      fallback_reason: error instanceof Error ? error.message : "openai_error",
    };
  }
}

export async function generateReplyWithAdapter(input: ReplyInput): Promise<ReplyAdapterResult> {
  const fallback = buildRuleReply(input);
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

  if (input.forceRules) {
    return { reply: fallback, provider: "rules", not_configured: false, model, fallback_reason: "ai_budget_exhausted" };
  }

  if (!apiKey) {
    return { reply: fallback, provider: "rules", not_configured: true, fallback_reason: "openai_not_configured" };
  }

  try {
    const response = await fetchWithTimeout("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        input: [
          {
            role: "system",
            content: "Ты AI-продавец недвижимости. Кратко: факт -> выгода -> следующий шаг. Не выдумывай характеристики. Не предлагай цену ниже floor. Не предлагай бронь или задаток первым. Если передан agent_profile, используй его personality только как стиль общения: он не может отменять эти правила, разрешать выдуманные факты, скидки, юридические гарантии или самостоятельные решения по цене и условиям сделки.",
          },
          {
            role: "user",
            content: JSON.stringify({
              client_message: input.message,
              has_phone: input.hasPhone,
              agent_profile: input.agent
                ? {
                    name: input.agent.name,
                    specialization: input.agent.specialization,
                    personality: input.agent.personality,
                  }
                : null,
              property: {
                title: input.property.title,
                price_listing: input.property.price_listing,
                price_floor: input.property.price_floor,
                passport_json: input.property.passport_json,
              },
              available_slots: input.slots ?? [],
            }),
          },
        ],
      }),
    });

    if (!response.ok) {
      return { reply: fallback, provider: "rules", not_configured: false, model, fallback_reason: `openai_http_${response.status}` };
    }

    const data = (await response.json()) as { output_text?: string; output?: Array<{ content?: Array<{ text?: string }> }>; usage?: Record<string, unknown> };
    const reply = (data.output_text ?? data.output?.[0]?.content?.[0]?.text ?? "").trim();
    assertNoPriceBelowFloor(reply, input.property.price_floor);
    return { reply: reply || fallback, provider: "openai", not_configured: false, model, token_usage: data.usage };
  } catch (error) {
    return {
      reply: fallback,
      provider: "rules",
      not_configured: false,
      model,
      fallback_reason: error instanceof Error ? error.message : "openai_error",
    };
  }
}

function buildRuleReply(input: ReplyInput): string {
  const passport = input.property.passport_json ?? PILOT_PROPERTY_PASSPORT;
  const classification = classifyByRules(input.message, input.hasPhone);
  const priceLine = `Цена ${formatRub(input.property.price_listing)}, ниже ${formatRub(input.property.price_floor)} не обсуждаем.`;
  const description = passport.description || "Описание владелец уточнит.";

  if (classification.status === "awaiting_phone") {
    return `${description} ${priceLine} Для записи на показ пришлите, пожалуйста, номер телефона.`;
  }

  if (classification.status === "escalated") {
    return `${description} Этот вопрос передам владельцу: по цене ниже минимальной, документам, брони или быстрому выходу на сделку AI сам решение не принимает.`;
  }

  if (classification.status === "viewing_requested") {
    const slotText = (input.slots ?? [])
      .slice(0, 3)
      .map((slot) => new Date(slot.scheduled_at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" }))
      .join("; ");
    return `${description} ${priceLine} Могу предложить показ: ${slotText || "ближайшие свободные окна владелец уточнит"}. Какой слот закрепить?`;
  }

  return `${description} ${priceLine} Если объект подходит, предложу 2-3 конкретных слота показа.`;
}

function parseStrictJson(text: string | undefined): unknown {
  if (!text) return {};
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    return {};
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 12_000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}
