import type { SupabaseClient } from "@supabase/supabase-js";

type AiGenerationType = "classification" | "reply";
type AiGenerationStatus = "success" | "fallback" | "failed";

export async function startAiGeneration(sb: SupabaseClient, input: {
  generationType: AiGenerationType;
  leadId: string | null;
  propertyId: string;
  ownerId: string | null;
  model: string;
  promptJson: Record<string, unknown>;
}): Promise<string | null> {
  const { data, error } = await sb
    .from("ai_generations")
    .insert({
      generation_type: input.generationType,
      lead_id: input.leadId,
      property_id: input.propertyId,
      owner_id: input.ownerId,
      model: input.model,
      prompt_json: input.promptJson,
      status: "started",
    })
    .select("id")
    .single();

  if (error) throw error;
  return data?.id ?? null;
}

export async function completeAiGeneration(sb: SupabaseClient, input: {
  id: string | null;
  leadId: string | null;
  propertyId: string;
  ownerId: string | null;
  provider: string;
  model: string | null;
  status: AiGenerationStatus;
  fallbackReason: string | null;
  tokenUsageJson: Record<string, unknown> | null;
  resultJson: Record<string, unknown>;
}): Promise<void> {
  if (!input.id) return;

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
      token_usage_json: input.tokenUsageJson,
      result_json: input.resultJson,
      completed_at: new Date().toISOString(),
    })
    .eq("id", input.id);

  if (error) throw error;
}
