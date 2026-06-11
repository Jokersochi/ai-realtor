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

  it("uses nested Responses API output when classifying leads", async () => {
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
                    reasons: ["buyer asked to see the flat today"],
                  }),
                },
              ],
            },
          ],
          usage: { total_tokens: 42 },
        }),
      })),
    );

    const result = await classifyLeadWithAdapter({
      message: "Можно посмотреть сегодня? Телефон +79991234567",
      hasPhone: true,
    });

    expect(result.provider).toBe("openai");
    expect(result.classification).toMatchObject({
      temperature: "hot",
      status: "viewing_requested",
      should_escalate_to_owner: true,
    });
    expect(result.token_usage).toEqual({ total_tokens: 42 });
  });

  it("falls back to rules when classification output is not valid JSON", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ output_text: "hot lead, book a viewing" }),
      })),
    );

    const result = await classifyLeadWithAdapter({
      message: "Актуально?",
      hasPhone: false,
    });

    expect(result.provider).toBe("rules");
    expect(result.fallback_reason).toBe("openai_invalid_json");
    expect(result.classification.status).toBe("in_conversation");
  });

  it("uses nested Responses API output when generating replies", async () => {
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
                  text: "Светлая квартира рядом с метро. Минимальная цена 8 500 000 руб. Когда удобно посмотреть?",
                },
              ],
            },
          ],
          usage: { total_tokens: 35 },
        }),
      })),
    );

    const result = await generateReplyWithAdapter({
      message: "Хочу посмотреть",
      hasPhone: true,
      property,
    });

    expect(result.provider).toBe("openai");
    expect(result.reply).toContain("Когда удобно посмотреть?");
    expect(result.token_usage).toEqual({ total_tokens: 35 });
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
});
