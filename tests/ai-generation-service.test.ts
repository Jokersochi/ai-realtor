import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { completeAiGeneration, startAiGeneration } from "@/lib/services/ai-generation-service";

type QueryCall = {
  table: string;
  operation?: "insert" | "update";
  payload?: Record<string, unknown>;
  selectColumns?: string;
  filters: Record<string, unknown>;
};

function createSupabaseMock(result: Record<string, unknown> = { id: "generation-1" }) {
  const calls: QueryCall[] = [];
  const sb = {
    from(table: string) {
      const call: QueryCall = { table, filters: {} };
      calls.push(call);
      return {
        insert(payload: Record<string, unknown>) {
          call.operation = "insert";
          call.payload = payload;
          return this;
        },
        update(payload: Record<string, unknown>) {
          call.operation = "update";
          call.payload = payload;
          return this;
        },
        select(columns: string) {
          call.selectColumns = columns;
          return this;
        },
        eq(column: string, value: unknown) {
          call.filters[column] = value;
          return this;
        },
        async single() {
          return { data: result, error: null };
        },
        then(resolve: (value: { error: null }) => void) {
          return Promise.resolve(resolve({ error: null }));
        },
      };
    },
  };

  return { sb, calls };
}

describe("AI generation service", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-31T10:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts a generation record and returns its id", async () => {
    const { sb, calls } = createSupabaseMock({ id: "generation-123" });

    const id = await startAiGeneration(sb as never, {
      generationType: "classification",
      leadId: null,
      propertyId: "property-1",
      ownerId: "owner-1",
      model: "gpt-4.1-mini",
      promptJson: { message: "Актуально?" },
    });

    expect(id).toBe("generation-123");
    expect(calls).toEqual([
      {
        table: "ai_generations",
        operation: "insert",
        payload: {
          generation_type: "classification",
          lead_id: null,
          property_id: "property-1",
          owner_id: "owner-1",
          model: "gpt-4.1-mini",
          prompt_json: { message: "Актуально?" },
          status: "started",
        },
        selectColumns: "id",
        filters: {},
      },
    ]);
  });

  it("does not update anything when completion has no generation id", async () => {
    const { sb, calls } = createSupabaseMock();

    await completeAiGeneration(sb as never, {
      id: null,
      leadId: "lead-1",
      propertyId: "property-1",
      ownerId: "owner-1",
      provider: "rules",
      model: null,
      status: "fallback",
      fallbackReason: "openai_invalid_json",
      tokenUsageJson: null,
      resultJson: { not_configured: false },
    });

    expect(calls).toEqual([]);
  });

  it("completes a generation record with provider metadata", async () => {
    const { sb, calls } = createSupabaseMock();

    await completeAiGeneration(sb as never, {
      id: "generation-123",
      leadId: "lead-1",
      propertyId: "property-1",
      ownerId: "owner-1",
      provider: "openai",
      model: "gpt-4.1-mini",
      status: "success",
      fallbackReason: null,
      tokenUsageJson: { input_tokens: 10, output_tokens: 5 },
      resultJson: { classification: { status: "viewing_requested" } },
    });

    expect(calls).toEqual([
      {
        table: "ai_generations",
        operation: "update",
        payload: {
          lead_id: "lead-1",
          property_id: "property-1",
          owner_id: "owner-1",
          provider: "openai",
          model: "gpt-4.1-mini",
          status: "success",
          fallback_reason: null,
          token_usage_json: { input_tokens: 10, output_tokens: 5 },
          result_json: { classification: { status: "viewing_requested" } },
          completed_at: "2026-05-31T10:00:00.000Z",
        },
        filters: { id: "generation-123" },
      },
    ]);
  });
});
