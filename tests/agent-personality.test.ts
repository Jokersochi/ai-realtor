import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildPersonalityFallback,
  generateAgentPersonalityWithAdapter,
} from "@/lib/adapters/agent-personality";

const originalEnv = { ...process.env };

describe("agent personality adapter", () => {
  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("uses deterministic rules when OpenAI is not configured", async () => {
    delete process.env.OPENAI_API_KEY;

    const result = await generateAgentPersonalityWithAdapter({
      specialization: "Продажи премиальной недвижимости",
    });

    expect(result.provider).toBe("rules");
    expect(result.not_configured).toBe(true);
    expect(result.suggestion).toContain("Продажи премиальной недвижимости");
    expect(result.suggestion).toContain("не выдумывает");
  });

  it("falls back when the provider returns an invalidly short personality", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ output_text: "Кратко." }),
      })),
    );

    const input = { specialization: "Инвестиционная недвижимость" };
    const result = await generateAgentPersonalityWithAdapter(input);

    expect(result.provider).toBe("rules");
    expect(result.fallback_reason).toBe("openai_invalid_personality");
    expect(result.suggestion).toBe(buildPersonalityFallback(input));
  });

  it("accepts a valid provider personality", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const suggestion =
      "Спокойный и профессиональный AI-риелтор. Сначала уточняет цель, бюджет и сроки, отвечает только подтвержденными фактами и передает нестандартные условия владельцу.";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ output_text: suggestion, usage: { total_tokens: 37 } }),
      })),
    );

    const result = await generateAgentPersonalityWithAdapter({
      specialization: "Премиальные квартиры",
    });

    expect(result.provider).toBe("openai");
    expect(result.suggestion).toBe(suggestion);
    expect(result.token_usage).toEqual({ total_tokens: 37 });
  });
});
