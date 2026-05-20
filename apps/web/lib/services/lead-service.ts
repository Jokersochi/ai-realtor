import type { SupabaseClient } from "@supabase/supabase-js";
import type { LeadInbound, LeadPatch } from "@ai-realtor/shared";

export async function listLeads(sb: SupabaseClient, propertyId?: string | null) {
  let query = sb
    .from("leads")
    .select("*, properties(title)")
    .order("created_at", { ascending: false });

  if (propertyId) query = query.eq("property_id", propertyId);
  return query.limit(200);
}

export async function getLeadDetail(sb: SupabaseClient, id: string) {
  const [leadResult, messagesResult, viewingsResult] = await Promise.all([
    sb.from("leads").select("*, properties(*)").eq("id", id).maybeSingle(),
    sb.from("lead_messages").select("*").eq("lead_id", id).order("created_at", { ascending: true }),
    sb.from("viewings").select("*").eq("lead_id", id).order("scheduled_at", { ascending: false }),
  ]);

  return { leadResult, messagesResult, viewingsResult };
}

export async function patchLead(sb: SupabaseClient, id: string, input: LeadPatch) {
  return sb.from("leads").update(input).eq("id", id).select().single();
}

export async function findExistingLead(sb: SupabaseClient, propertyId: string, input: LeadInbound) {
  if (input.external_id) {
    const byExternal = await sb
      .from("leads")
      .select("*")
      .eq("property_id", propertyId)
      .eq("source", input.source)
      .eq("external_id", input.external_id)
      .maybeSingle();
    if (byExternal.data) return byExternal;
  }

  if (input.phone) {
    return sb
      .from("leads")
      .select("*")
      .eq("property_id", propertyId)
      .eq("phone", input.phone)
      .maybeSingle();
  }

  return { data: null, error: null };
}
