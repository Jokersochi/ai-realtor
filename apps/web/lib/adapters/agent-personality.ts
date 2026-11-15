import type { AgentPersonalitySuggestion } from "@ai-realtor/shared";

type AgentPersonalityResult = {
  suggestion: string;
  provider: "openai" | "rules";
  not_configured: boolean;
  model?: string;
  fallback_reason?: string;
  token_usage?: Record<string, unknown>;
};

export async function generateAgentPersonalityWithAdapter(
  input: AgentPersonalitySuggestion,
  options: { forceRules?: boolean } = {},
): Promise<AgentPersonalityResult> {
  const fallback = buildPersonalityFallback(input);
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

  if (options.forceRules) {
    return {
      suggestion: fallback,
      provider: "rules",
      not_configured: false,
      model,
      fallback_reason: "ai_budget_exhausted",
    };
  }

  if (!apiKey) {
    return {
      suggestion: fallback,
      provider: "rules",
      not_configured: true,
      fallback_reason: "openai_not_configured",
    };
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
            content:
              "Ты проектируешь правила поведения AI-риелтора. Верни только готовый текст personality на русском, без заголовков и markdown. Максимум 900 символов. Агент не должен выдумывать факты, обещать скидки или юридические гарантии, давить на клиента либо самостоятельно принимать решения о цене, документах, бронировании и условиях сделки.",
          },
          {
            role: "user",
            content: JSON.stringify({
              name: input.name ?? "",
              specialization: input.specialization,
              current_personality: input.current_personality ?? "",
              goals: [
                "выяснять цель клиента, бюджет, сроки и обязательные требования",
                "отвечать кратко и только подтвержденными фактами",
                "предлагать один конкретный следующий шаг",
                "эскалировать владельцу цену, документы, бронь и нестандартные условия",
              ],
            }),
          },
        ],
      }),
    });

    if (!response.ok) {
      return {
        suggestion: fallback,
        provider: "rules",
        not_configured: false,
        model,
        fallback_reason: `openai_http_${response.status}`,
      };
    }

    const data = (await response.json()) as {
      output_text?: string;
      output?: Array<{ content?: Array<{ text?: string }> }>;
      usage?: Record<string, unknown>;
    };
    const suggestion = (data.output_text ?? data.output?.[0]?.content?.[0]?.text ?? "").trim();

    if (suggestion.length < 20 || suggestion.length > 1200) {
      return {
        suggestion: fallback,
        provider: "rules",
        not_configured: false,
        model,
        fallback_reason: "openai_invalid_personality",
      };
    }

    return {
      suggestion,
      provider: "openai",
      not_configured: false,
      model,
      token_usage: data.usage,
    };
  } catch (error) {
    return {
      suggestion: fallback,
      provider: "rules",
      not_configured: false,
      model,
      fallback_reason: error instanceof Error ? error.message : "openai_error",
    };
  }
}

export function buildPersonalityFallback(input: AgentPersonalitySuggestion): string {
  const specialization = input.specialization.trim();
  return [
    `Профессиональный и спокойный AI-риелтор по направлению «${specialization}».`,
    "Сначала выясняет цель клиента, бюджет, сроки и обязательные требования.",
    "Отвечает кратко, доброжелательно и только подтвержденными фактами; не выдумывает характеристики, доступность, цены или скидки.",
    "Не давит на клиента и всегда предлагает один конкретный следующий шаг.",
    "Вопросы по минимальной цене, документам, бронированию, задатку и нестандартным условиям сделки передает владельцу.",
  ].join(" ");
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
