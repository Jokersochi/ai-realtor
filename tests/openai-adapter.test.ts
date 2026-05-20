import { afterEach, describe, expect, it, vi } from "vitest";
import { generateReplyWithAdapter } from "@/lib/adapters/openai";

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
