import type { SupabaseClient } from "@supabase/supabase-js";
import type { ViewingCreate } from "@ai-realtor/shared";
import { validateLeadCanBeScheduled } from "@/lib/schedule";

export async function listViewings(sb: SupabaseClient, propertyId?: string | null) {
  let query = sb
    .from("viewings")
    .select("*, leads(name, phone, temperature, status)")
    .order("scheduled_at", { ascending: true });

  if (propertyId) query = query.eq("property_id", propertyId);
  return query;
}

export async function createViewing(sb: SupabaseClient, input: ViewingCreate) {
  const leadResult = await sb.from("leads").select("*").eq("id", input.lead_id).maybeSingle();
  if (leadResult.error || !leadResult.data) return { data: null, error: leadResult.error ?? new Error("lead_not_found") };

  const leadScheduleError = validateLeadCanBeScheduled(leadResult.data);
  if (leadScheduleError) return { data: null, error: new Error(leadScheduleError) };

  const result = await sb
    .from("viewings")
    .insert({
      lead_id: leadResult.data.id,
      property_id: leadResult.data.property_id,
      scheduled_at: input.scheduled_at,
      ends_at: input.ends_at,
      status: "awaiting_confirmation",
      confirmation_status: "pending",
    })
    .select()
    .single();

  if (!result.error && result.data) {
    await sb.from("leads").update({ status: "viewing_scheduled" }).eq("id", leadResult.data.id);
  }

  return result;
}

export async function confirmViewing(sb: SupabaseClient, id: string) {
  const result = await sb
    .from("viewings")
    .update({ status: "confirmed", confirmation_status: "confirmed", confirmed_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (!result.error && result.data) {
    await sb.from("leads").update({ status: "viewing_confirmed" }).eq("id", result.data.lead_id);
  }
  return result;
}

export async function cancelViewing(sb: SupabaseClient, id: string) {
  const result = await sb
    .from("viewings")
    .update({ status: "cancelled", confirmation_status: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (!result.error && result.data) {
    await sb.from("leads").update({ status: "paused" }).eq("id", result.data.lead_id);
  }
  return result;
}

export async function completeViewing(sb: SupabaseClient, id: string, noShow: boolean) {
  const targetStatus = noShow ? "no_show" : "completed";
  const current = await sb
    .from("viewings")
    .select("id, lead_id, status")
    .eq("id", id)
    .maybeSingle();

  if (current.error || !current.data) {
    return { data: null, error: current.error ?? new Error("viewing_not_found"), no_show_count: null };
  }

  if (current.data.status === targetStatus) {
    const lead = await sb.from("leads").select("no_show_count").eq("id", current.data.lead_id).single();
    return { data: current.data, error: null, no_show_count: lead.data?.no_show_count ?? 0 };
  }

  if (["completed", "no_show", "cancelled"].includes(current.data.status)) {
    return { data: null, error: new Error("viewing_terminal_state_conflict"), no_show_count: null };
  }

  // The status predicate makes the transition first-writer-wins. PostgreSQL
  // re-checks the WHERE clause after a concurrent row lock is released, so a
  // second completion request cannot win the same transition.
  const result = await sb
    .from("viewings")
    .update({
      status: targetStatus,
      no_show_flag: noShow,
      completed_at: noShow ? null : new Date().toISOString(),
      confirmation_status: noShow ? "missed" : "completed",
    })
    .eq("id", id)
    .eq("status", current.data.status)
    .select()
    .maybeSingle();

  if (result.error) return { ...result, no_show_count: null };

  if (!result.data) {
    const latest = await sb
      .from("viewings")
      .select("id, lead_id, status")
      .eq("id", id)
      .maybeSingle();

    if (latest.error || !latest.data || latest.data.status !== targetStatus) {
      return { data: null, error: latest.error ?? new Error("viewing_terminal_state_conflict"), no_show_count: null };
    }

    const lead = await sb.from("leads").select("no_show_count").eq("id", latest.data.lead_id).single();
    return { data: latest.data, error: null, no_show_count: lead.data?.no_show_count ?? 0 };
  }

  const lead = await sb.from("leads").select("no_show_count").eq("id", result.data.lead_id).single();
  const nextNoShowCount = noShow ? (lead.data?.no_show_count ?? 0) + 1 : 0;
  await sb
    .from("leads")
    .update({
      status: noShow ? "paused" : "viewing_done",
      no_show_count: nextNoShowCount,
      manual_confirmation_required: nextNoShowCount >= 2,
    })
    .eq("id", result.data.lead_id);

  return { ...result, no_show_count: nextNoShowCount };
}
