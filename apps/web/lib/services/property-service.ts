import type { SupabaseClient } from "@supabase/supabase-js";
import type { PropertyCreate, PropertyUpdate } from "@ai-realtor/shared";

export async function listProperties(sb: SupabaseClient) {
  return sb.from("properties").select("*").order("created_at", { ascending: true });
}

export async function getProperty(sb: SupabaseClient, id: string) {
  return sb.from("properties").select("*").eq("id", id).maybeSingle();
}

export async function createProperty(sb: SupabaseClient, ownerId: string, input: PropertyCreate) {
  return sb.from("properties").insert({ ...input, owner_id: ownerId }).select().single();
}

export async function updateProperty(sb: SupabaseClient, id: string, input: PropertyUpdate) {
  return sb.from("properties").update(input).eq("id", id).select().single();
}
