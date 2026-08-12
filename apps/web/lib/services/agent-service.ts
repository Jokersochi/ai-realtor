import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentCreate } from "@ai-realtor/shared";

export async function listAgents(sb: SupabaseClient) {
  return sb.from("agents").select("*").order("created_at", { ascending: true });
}

export async function createAgent(sb: SupabaseClient, ownerId: string, input: AgentCreate) {
  return sb
    .from("agents")
    .insert({
      ...input,
      owner_id: ownerId,
      status: "idle",
      listings_count: 0,
      deals_closed: 0,
    })
    .select()
    .single();
}
