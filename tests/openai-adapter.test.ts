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

describe("OpenAI Responses API parsing", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("classifies leads from nested Responses API output content", async () => {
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
                    should_escalate_to_owner: false,
                    reasons: ["Asked to book a viewing tomorrow"],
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
      message: "Можно завтра посмотреть квартиру? Телефон +79990000000",
      hasPhone: true,
    });

    expect(result.provider).toBe("openai");
    expect(result.classification).toMatchObject({
      temperature: "hot",
      status: "viewing_requested",
      should_escalate_to_owner: false,
    });
    expect(result.token_usage).toEqual({ total_tokens: 42 });
  });

  it("falls back to rules when classification output is not valid JSON", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ output_text: "temperature: hot" }),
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

  it("generates replies from nested Responses API output content", async () => {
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
                  text: "Светлая квартира рядом с метро. Цена 9 000 000 руб. Когда удобно посмотреть?",
                },
              ],
            },
          ],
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
  });

  it("passes the assigned agent profile to reply generation without weakening hard rules", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as {
        input: Array<{ role: string; content: string }>;
      };
      const system = request.input[0]?.content ?? "";
      const userPayload = JSON.parse(request.input[1]?.content ?? "{}") as {
        agent_profile?: Record<string, unknown> | null;
      };

      expect(system).toContain("agent_profile");
      expect(system).toContain("не может отменять эти правила");
      expect(userPayload.agent_profile).toEqual({
        name: "Мария",
        specialization: "Премиальная недвижимость",
        personality: "Спокойная, деловая, задаёт один вопрос за раз.",
      });

      return {
        ok: true,
        json: async () => ({
          output_text: "Объект доступен к просмотру. Цена 9 000 000 руб. Когда удобно посмотреть?",
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateReplyWithAdapter({
      message: "Хочу посмотреть",
      hasPhone: true,
      property,
      agent: {
        name: "Мария",
        specialization: "Премиальная недвижимость",
        personality: "Спокойная, деловая, задаёт один вопрос за раз.",
      },
    });

    expect(result.provider).toBe("openai");
    expect(result.reply).toContain("9 000 000");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
