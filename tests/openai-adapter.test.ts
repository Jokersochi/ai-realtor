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
});

describe("OpenAI Responses API output parsing", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("classifies leads from nested Responses API content when output_text is absent", async () => {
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
                    reasons: ["client_requests_viewing"],
                  }),
                },
              ],
            },
          ],
          usage: { input_tokens: 21, output_tokens: 13 },
        }),
      })),
    );

    const result = await classifyLeadWithAdapter({
      message: "Хочу посмотреть завтра, телефон +7 999 123-45-67",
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
        reasons: ["client_requests_viewing"],
      },
      token_usage: { input_tokens: 21, output_tokens: 13 },
    });
  });

  it("falls back to rule classification when OpenAI returns invalid JSON", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ output_text: "not json" }),
      })),
    );

    const result = await classifyLeadWithAdapter({
      message: "Актуально?",
      hasPhone: false,
      propertyContext: property.passport_json,
    });

    expect(result.provider).toBe("rules");
    expect(result.fallback_reason).toBe("openai_invalid_json");
    expect(result.classification).toEqual({
      temperature: "warm",
      status: "in_conversation",
      should_escalate_to_owner: false,
      reasons: ["availability_question_only"],
    });
  });

  it("generates replies from nested Responses API content when output_text is absent", async () => {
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
                  text: "  Nested OpenAI reply: показ возможен завтра в 12:00.  ",
                },
              ],
            },
          ],
          usage: { input_tokens: 18, output_tokens: 9 },
        }),
      })),
    );

    const result = await generateReplyWithAdapter({
      message: "Можно завтра посмотреть?",
      hasPhone: true,
      property,
    });

    expect(result).toMatchObject({
      provider: "openai",
      not_configured: false,
      reply: "Nested OpenAI reply: показ возможен завтра в 12:00.",
      token_usage: { input_tokens: 18, output_tokens: 9 },
    });
  });
});
