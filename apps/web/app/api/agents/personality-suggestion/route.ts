import { agentPersonalitySuggestionSchema } from "@ai-realtor/shared";
import { generateAgentPersonalityWithAdapter } from "@/lib/adapters/agent-personality";
import { validationError, jsonOk } from "@/lib/http";
import { requireUserForRequest } from "@/lib/supabase-server";
import { blockedBudgetState, enforcePricedModel, getAiBudgetState } from "@/lib/services/ai-cost-service";
import { completeAiGeneration, startAiGeneration } from "@/lib/services/ai-generation-service";

export async function POST(req: Request) {
  const auth = await requireUserForRequest(req);
  if (auth.response) return auth.response;

  const parsed = agentPersonalitySuggestionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return validationError(parsed.error);

  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
  let budget = enforcePricedModel(
    await getAiBudgetState(auth.sb, auth.user.id).catch(() => blockedBudgetState()),
    model,
  );
  let generationId: string | null = null;

  if (!budget.blocked) {
    try {
      generationId = await startAiGeneration(auth.sb, {
        generationType: "personality",
        leadId: null,
        propertyId: null,
        ownerId: auth.user.id,
        model,
        promptJson: {
          endpoint: "/api/agents/personality-suggestion",
          specialization: parsed.data.specialization,
        },
      });
    } catch {
      budget = blockedBudgetState();
    }
  }

  const result = await generateAgentPersonalityWithAdapter(parsed.data, {
    forceRules: budget.blocked || !generationId,
  });

  if (generationId) {
    await completeAiGeneration(auth.sb, {
      id: generationId,
      leadId: null,
      propertyId: null,
      ownerId: auth.user.id,
      provider: result.provider,
      model: result.model ?? model,
      status: result.provider === "openai" ? "success" : "fallback",
      fallbackReason: result.fallback_reason ?? null,
      tokenUsageJson: result.token_usage ?? null,
      resultJson: { suggestion: result.suggestion },
    }).catch(() => {});
    budget = enforcePricedModel(
      await getAiBudgetState(auth.sb, auth.user.id).catch(() => blockedBudgetState()),
      model,
    );
  }

  return jsonOk({ ...result, budget, ai_generation_id: generationId });
}
