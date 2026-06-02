import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyLeadWithAdapter, generateReplyWithAdapter } from "@/lib/adapters/openai";

const originalEnv = { ...process.env };

const property = {
  title: "Пилотный объект",
  price_listing: 9_000_000,
  price_floor: 8_500_000,
  passport_json: {
    type: "apartment" as const,
    rooms: 2,
    area: 54,
    floor: 7,
    renovation: "свежий ремонт",
    documents: "готовы",
    description: "Светлая квартира рядом с метро.",
  },
};

describe("OpenAI reply price guard", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("falls back to the rule reply when OpenAI suggests a price below floor", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ output_text: "Можем обсудить 8 000 000 руб, приезжайте на показ." }),
      })),
    );

    const result = await generateReplyWithAdapter({
      message: "Сделаете скидку?",
      hasPhone: true,
      property,
    });

    expect(result.provider).toBe("rules");
    expect(result.reply).not.toContain("8 000 000");
    expect(result.reply.replace(/\s/g, " ")).toContain("8 500 000");
    expect(result.fallback_reason).toMatch(/below floor/);
  });

  it("reads replies from nested Responses API output content", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          output: [{ content: [{ text: "Светлая квартира рядом с метро. Цена 9 000 000 руб. Готов предложить показ." }] }],
          usage: { total_tokens: 42 },
        }),
      })),
    );

    const result = await generateReplyWithAdapter({
      message: "Когда можно посмотреть?",
      hasPhone: true,
      property,
    });

    expect(result).toMatchObject({
      provider: "openai",
      not_configured: false,
      reply: "Светлая квартира рядом с метро. Цена 9 000 000 руб. Готов предложить показ.",
      token_usage: { total_tokens: 42 },
    });
  });
});

describe("OpenAI classification adapter", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("reads valid classifications from nested Responses API output content", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          output: [
            {
              content: [
                {
                  text: JSON.stringify({
                    temperature: "hot",
                    status: "viewing_requested",
                    should_escalate_to_owner: true,
                    reasons: ["просит показ сегодня"],
                  }),
                },
              ],
            },
          ],
          usage: { total_tokens: 31 },
        }),
      })),
    );

    const result = await classifyLeadWithAdapter({
      message: "Можно сегодня посмотреть? Телефон +79990000000",
      hasPhone: true,
      propertyContext: property.passport_json,
    });

    expect(result).toMatchObject({
      provider: "openai",
      not_configured: false,
      classification: {
        temperature: "hot",
        status: "viewing_requested",
        should_escalate_to_owner: true,
        reasons: ["просит показ сегодня"],
      },
      token_usage: { total_tokens: 31 },
    });
  });

  it("falls back to rules when classification output is not strict JSON", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ output_text: "temperature=hot, status=viewing_requested" }),
      })),
    );

    const result = await classifyLeadWithAdapter({
      message: "Актуально?",
      hasPhone: false,
    });

    expect(result.provider).toBe("rules");
    expect(result.not_configured).toBe(false);
    expect(result.fallback_reason).toBe("openai_invalid_json");
    expect(result.classification.reasons).toContain("asked about listing actuality");
  });
});
