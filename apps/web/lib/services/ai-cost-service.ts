import type { SupabaseClient } from "@supabase/supabase-js";

type Usage = Record<string, unknown> | null | undefined;

export type AiBudgetState = {
  daily_cost_usd: number;
  monthly_cost_usd: number;
  daily_budget_usd: number;
  monthly_budget_usd: number;
  calls_today: number;
  input_tokens_today: number;
  output_tokens_today: number;
  warning: boolean;
  blocked: boolean;
  reason:
    | "ok"
    | "warning"
    | "daily_budget_exhausted"
    | "monthly_budget_exhausted"
    | "missing_owner"
    | "budget_check_failed"
    | "unpriced_model"
    | "accounting_incomplete";
};

const DEFAULT_DAILY_BUDGET_USD = 1;
const DEFAULT_MONTHLY_BUDGET_USD = 20;

const PRICING_USD_PER_MILLION: Record<string, { input: number; cachedInput: number; output: number }> = {
  "gpt-4.1-mini": { input: 0.4, cachedInput: 0.1, output: 1.6 },
  "gpt-4.1": { input: 2, cachedInput: 0.5, output: 8 },
  "gpt-4.1-nano": { input: 0.1, cachedInput: 0.025, output: 0.4 },
};

function finiteNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

export function isPricedAiModel(model: string | null | undefined): boolean {
  return Boolean(model && PRICING_USD_PER_MILLION[model]);
}

export function estimateAiCostUsd(model: string | null | undefined, usage: Usage): number {
  if (!model || !usage) return 0;
  const price = PRICING_USD_PER_MILLION[model];
  if (!price) return 0;

  const input = finiteNumber(usage.input_tokens ?? usage.prompt_tokens);
  const output = finiteNumber(usage.output_tokens ?? usage.completion_tokens);
  const details = usage.input_tokens_details;
  const cached = details && typeof details === "object"
    ? finiteNumber((details as Record<string, unknown>).cached_tokens)
    : finiteNumber(usage.cached_input_tokens);
  const uncached = Math.max(0, input - cached);

  return Number((((uncached * price.input) + (cached * price.cachedInput) + (output * price.output)) / 1_000_000).toFixed(8));
}

export function usageWithEstimatedCost(model: string | null | undefined, usage: Usage): Record<string, unknown> | null {
  if (!usage) return null;
  return {
    ...usage,
    estimated_cost_usd: estimateAiCostUsd(model, usage),
    pricing_basis: isPricedAiModel(model) ? `${model}:standard` : "unknown_model",
  };
}

function envBudget(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function costFromUsage(value: unknown): number {
  if (!value || typeof value !== "object") return 0;
  return finiteNumber((value as Record<string, unknown>).estimated_cost_usd);
}

function tokensFromUsage(value: unknown): { input: number; output: number } {
  if (!value || typeof value !== "object") return { input: 0, output: 0 };
  const usage = value as Record<string, unknown>;
  return {
    input: finiteNumber(usage.input_tokens ?? usage.prompt_tokens),
    output: finiteNumber(usage.output_tokens ?? usage.completion_tokens),
  };
}

export function blockedBudgetState(reason: AiBudgetState["reason"] = "budget_check_failed"): AiBudgetState {
  return {
    daily_cost_usd: 0,
    monthly_cost_usd: 0,
    daily_budget_usd: envBudget("AI_DAILY_BUDGET_USD", DEFAULT_DAILY_BUDGET_USD),
    monthly_budget_usd: envBudget("AI_MONTHLY_BUDGET_USD", DEFAULT_MONTHLY_BUDGET_USD),
    calls_today: 0,
    input_tokens_today: 0,
    output_tokens_today: 0,
    warning: true,
    blocked: true,
    reason,
  };
}

export function enforcePricedModel(state: AiBudgetState, model: string | null | undefined): AiBudgetState {
  return isPricedAiModel(model) ? state : blockedBudgetState("unpriced_model");
}

export async function getAiBudgetState(
  sb: SupabaseClient,
  ownerId: string | null | undefined,
  now = new Date(),
): Promise<AiBudgetState> {
  const dailyBudget = envBudget("AI_DAILY_BUDGET_USD", DEFAULT_DAILY_BUDGET_USD);
  const monthlyBudget = envBudget("AI_MONTHLY_BUDGET_USD", DEFAULT_MONTHLY_BUDGET_USD);

  if (!ownerId) return blockedBudgetState("missing_owner");

  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const { data, error } = await sb
    .from("ai_generations")
    .select("token_usage_json, started_at, status")
    .eq("owner_id", ownerId)
    .gte("started_at", monthStart.toISOString());

  if (error) throw new Error(error.message);

  let daily = 0;
  let monthly = 0;
  let callsToday = 0;
  let inputTokensToday = 0;
  let outputTokensToday = 0;
  let accountingIncomplete = false;

  for (const row of data ?? []) {
    if (row.status === "started") accountingIncomplete = true;
    const cost = costFromUsage(row.token_usage_json);
    monthly += cost;
    if (new Date(row.started_at).getTime() >= dayStart.getTime()) {
      const tokens = tokensFromUsage(row.token_usage_json);
      daily += cost;
      callsToday += row.token_usage_json ? 1 : 0;
      inputTokensToday += tokens.input;
      outputTokensToday += tokens.output;
    }
  }

  daily = Number(daily.toFixed(8));
  monthly = Number(monthly.toFixed(8));
  const dailyRatio = daily / dailyBudget;
  const monthlyRatio = monthly / monthlyBudget;
  const blocked = accountingIncomplete || dailyRatio >= 1 || monthlyRatio >= 1;
  const warning = blocked || dailyRatio >= 0.8 || monthlyRatio >= 0.8;
  const reason: AiBudgetState["reason"] = accountingIncomplete
    ? "accounting_incomplete"
    : dailyRatio >= 1
      ? "daily_budget_exhausted"
      : monthlyRatio >= 1
        ? "monthly_budget_exhausted"
        : warning
          ? "warning"
          : "ok";

  return {
    daily_cost_usd: daily,
    monthly_cost_usd: monthly,
    daily_budget_usd: dailyBudget,
    monthly_budget_usd: monthlyBudget,
    calls_today: callsToday,
    input_tokens_today: inputTokensToday,
    output_tokens_today: outputTokensToday,
    warning,
    blocked,
    reason,
  };
}
