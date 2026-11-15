import { describe, expect, it } from "vitest";
import { completeAiGeneration, startAiGeneration } from "@/lib/services/ai-generation-service";

function startClient(result: { data?: { id?: string } | null; error?: { message: string } | null } = {}) {
  const calls: Array<{ table: string; payload: Record<string, unknown>; select: string | undefined }> = [];
  const sb = {
    from(table: string) {
      return {
        insert(payload: Record<string, unknown>) {
          calls.push({ table, payload, select: undefined });
          return this;
        },
        select(columns: string) {
          calls[calls.length - 1].select = columns;
          return this;
        },
        async single() {
          return {
            data: result.data ?? { id: "generation-1" },
            error: result.error ?? null,
          };
        },
      };
    },
  };

  return { sb, calls };
}

function completeClient(result: { error?: { message: string } | null } = {}) {
  const calls: Array<{ table: string; payload: Record<string, unknown>; filters: Record<string, string> }> = [];
  const sb = {
    from(table: string) {
      const filters: Record<string, string> = {};
      return {
        update(payload: Record<string, unknown>) {
          calls.push({ table, payload, filters });
          return this;
        },
        eq(column: string, value: string) {
          filters[column] = value;
          return Promise.resolve({ error: result.error ?? null });
        },
      };
    },
  };

  return { sb, calls };
}

describe("AI generation persistence", () => {
  it("starts a generation audit row and returns its id", async () => {
    const { sb, calls } = startClient();

    const id = await startAiGeneration(sb as never, {
      generationType: "classification",
      leadId: null,
      propertyId: "property-1",
      ownerId: "owner-1",
      model: "gpt-4.1-mini",
      promptJson: { message: "Актуально?", has_phone: false },
    });

    expect(id).toBe("generation-1");
    expect(calls).toEqual([
      {
        table: "ai_generations",
        select: "id",
        payload: {
          generation_type: "classification",
          lead_id: null,
          property_id: "property-1",
          owner_id: "owner-1",
          model: "gpt-4.1-mini",
          status: "started",
          prompt_json: { message: "Актуально?", has_phone: false },
        },
      },
    ]);
  });

  it("fails loudly when starting a generation row fails", async () => {
    const { sb } = startClient({ error: { message: "relation does not exist" } });

    await expect(
      startAiGeneration(sb as never, {
        generationType: "reply",
        leadId: "lead-1",
        propertyId: "property-1",
        ownerId: null,
        model: "gpt-4.1-mini",
        promptJson: { message: "Покажите завтра" },
      }),
    ).rejects.toThrow("relation does not exist");
  });

  it("completes a generation audit row with provider result and cost metadata", async () => {
    const { sb, calls } = completeClient();

    await completeAiGeneration(sb as never, {
      id: "generation-1",
      leadId: "lead-1",
      propertyId: "property-1",
      ownerId: "owner-1",
      provider: "openai",
      model: "gpt-4.1-mini",
      status: "success",
      fallbackReason: null,
      tokenUsageJson: { input_tokens: 1000, output_tokens: 500 },
      resultJson: { reply: "Добрый день" },
    });

    expect(calls).toEqual([
      {
        table: "ai_generations",
        filters: { id: "generation-1" },
        payload: {
          lead_id: "lead-1",
          property_id: "property-1",
          owner_id: "owner-1",
          provider: "openai",
          model: "gpt-4.1-mini",
          status: "success",
          fallback_reason: null,
          token_usage_json: {
            input_tokens: 1000,
            output_tokens: 500,
            estimated_cost_usd: 0.0012,
            pricing_basis: "gpt-4.1-mini:standard",
          },
          result_json: { reply: "Добрый день" },
          completed_at: expect.any(String),
        },
      },
    ]);
  });

  it("fails loudly when completing a generation row fails", async () => {
    const { sb } = completeClient({ error: { message: "row level security violation" } });

    await expect(
      completeAiGeneration(sb as never, {
        id: "generation-1",
        leadId: "lead-1",
        propertyId: "property-1",
        ownerId: "owner-1",
        provider: "rules",
        model: null,
        status: "fallback",
        fallbackReason: "openai_not_configured",
        tokenUsageJson: null,
        resultJson: { not_configured: true },
      }),
    ).rejects.toThrow("row level security violation");
  });
});
