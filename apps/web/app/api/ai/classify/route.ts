import { NextRequest } from "next/server";
import { aiClassifyRequestSchema } from "@ai-realtor/shared";
import { classifyLeadWithAdapter } from "@/lib/adapters/openai";
import { getClientIp, jsonError, jsonOk, validationError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { requireUserOrAutomation } from "@/lib/supabase-server";
import { blockedBudgetState, enforcePricedModel, getAiBudgetState } from "@/lib/services/ai-cost-service";
import { completeAiGeneration, startAiGeneration } from "@/lib/services/ai-generation-service";

export async function POST(req: NextRequest) {
  const rate = await checkRateLimit(`ai-classify:${getClientIp(req)}`, 60, 60_000);
  if (!rate.ok) return jsonError("rate_limited", 429, { retry_after: rate.retryAfter }, "Too many AI classify requests.");

  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;

  const parsed = aiClassifyRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const ownerId = auth.mode === "owner" ? auth.user.id : null;
  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
  let budget = enforcePricedModel(
    await getAiBudgetState(auth.sb, ownerId).catch(() => blockedBudgetState()),
    model,
  );
  let generationId: string | null = null;

  if (!budget.blocked) {
    try {
      generationId = await startAiGeneration(auth.sb, {
        generationType: "classification",
        leadId: null,
        propertyId: null,
        ownerId,
        model,
        promptJson: {
          message: parsed.data.message,
          has_phone: parsed.data.has_phone,
          property_context: parsed.data.property_context ?? {},
          endpoint: "/api/ai/classify",
        },
      });
    } catch {
      budget = blockedBudgetState();
    }
  }

  const result = await classifyLeadWithAdapter({
    message: parsed.data.message,
    hasPhone: parsed.data.has_phone,
    propertyContext: parsed.data.property_context,
    forceRules: budget.blocked || !generationId,
  });

  if (generationId) {
    await completeAiGeneration(auth.sb, {
      id: generationId,
      leadId: null,
      propertyId: null,
      ownerId,
      provider: result.provider,
      model: result.model ?? model,
      status: result.provider === "openai" ? "success" : "fallback",
      fallbackReason: result.fallback_reason ?? null,
      tokenUsageJson: result.token_usage ?? null,
      resultJson: { classification: result.classification },
    }).catch(() => {});
    budget = enforcePricedModel(
      await getAiBudgetState(auth.sb, ownerId).catch(() => blockedBudgetState()),
      model,
    );
  }

  return jsonOk({ ...result, budget });
}
