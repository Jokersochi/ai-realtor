import { afterEach, describe, expect, it } from "vitest";
import {
  blockedBudgetState,
  estimateAiCostUsd,
  getAiBudgetState,
  usageWithEstimatedCost,
} from "@/lib/services/ai-cost-service";

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
});

describe("AI cost guardrails", () => {
  it("calculates standard gpt-4.1-mini usage including cached input", () => {
    const cost = estimateAiCostUsd("gpt-4.1-mini", {
      input_tokens: 1000,
      output_tokens: 500,
      input_tokens_details: { cached_tokens: 200 },
    });
    expect(cost).toBe(0.00114);
  });

  it("persists a pricing basis and estimated cost", () => {
    expect(usageWithEstimatedCost("gpt-4.1-mini", { input_tokens: 1000, output_tokens: 500 })).toEqual({
      input_tokens: 1000,
      output_tokens: 500,
      estimated_cost_usd: 0.0012,
      pricing_basis: "gpt-4.1-mini:standard",
    });
  });

  it("fails closed when an owner cannot be attributed", async () => {
    const state = await getAiBudgetState({} as never, null);
    expect(state.blocked).toBe(true);
    expect(state.reason).toBe("missing_owner");
  });

  it("warns at 80 percent and blocks at 100 percent", async () => {
    process.env.AI_DAILY_BUDGET_USD = "1";
    process.env.AI_MONTHLY_BUDGET_USD = "20";
    const rows = [
      {
        token_usage_json: { estimated_cost_usd: 1, input_tokens: 100, output_tokens: 50 },
        started_at: "2026-08-27T10:00:00.000Z",
      },
    ];
    const sb = {
      from() {
        return {
          select() { return this; },
          eq() { return this; },
          async gte() { return { data: rows, error: null }; },
        };
      },
    };

    const state = await getAiBudgetState(sb as never, "owner-1", new Date("2026-08-27T12:00:00.000Z"));
    expect(state.blocked).toBe(true);
    expect(state.warning).toBe(true);
    expect(state.reason).toBe("daily_budget_exhausted");
    expect(state.calls_today).toBe(1);
    expect(state.input_tokens_today).toBe(100);
    expect(state.output_tokens_today).toBe(50);
  });

  it("returns a safe blocked state when accounting fails", () => {
    expect(blockedBudgetState().blocked).toBe(true);
    expect(blockedBudgetState().reason).toBe("budget_check_failed");
  });
});
