import type { SupabaseClient } from "@supabase/supabase-js";
import { usageWithEstimatedCost } from "@/lib/services/ai-cost-service";

type GenerationStatus = "success" | "fallback" | "failed";
type GenerationType = "classification" | "reply" | "personality";

export async function startAiGeneration(
  sb: SupabaseClient,
  input: {
    generationType: GenerationType;
    leadId: string | null;
    propertyId: string | null;
    ownerId: string | null;
    model: string;
    promptJson: Record<string, unknown>;
  },
): Promise<string | null> {
  const { data, error } = await sb
    .from("ai_generations")
    .insert({
      generation_type: input.generationType,
      lead_id: input.leadId,
      property_id: input.propertyId,
      owner_id: input.ownerId,
      model: input.model,
      status: "started",
      prompt_json: input.promptJson,
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

export async function completeAiGeneration(
  sb: SupabaseClient,
  input: {
    id: string;
    leadId: string | null;
    propertyId: string | null;
    ownerId: string | null;
    provider: string;
    model: string | null;
    status: GenerationStatus;
    fallbackReason: string | null;
    tokenUsageJson: Record<string, unknown> | null;
    resultJson: Record<string, unknown>;
  },
) {
  const { error } = await sb
    .from("ai_generations")
    .update({
      lead_id: input.leadId,
      property_id: input.propertyId,
      owner_id: input.ownerId,
      provider: input.provider,
      model: input.model,
      status: input.status,
      fallback_reason: input.fallbackReason,
      token_usage_json: usageWithEstimatedCost(input.model, input.tokenUsageJson),
      result_json: input.resultJson,
      completed_at: new Date().toISOString(),
    })
    .eq("id", input.id);

  if (error) throw new Error(error.message);
}
