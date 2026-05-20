import { nextAvailableSlots, RULES, type Lead, type TimeSlot } from "@ai-realtor/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serviceClient } from "./supabase-server";

const ACTIVE_VIEWING_STATUSES = ["requested", "awaiting_confirmation", "confirmed"] as const;

export async function suggestViewingSlots(
  propertyId: string,
  limit = 3,
  client?: SupabaseClient,
): Promise<{ scheduled_at: string; ends_at: string }[]> {
  const sb = client ?? serviceClient();
  const from = new Date();
  const to = new Date(from.getTime() + 7 * 86_400_000);

  const { data, error } = await sb
    .from("viewings")
    .select("scheduled_at, ends_at")
    .eq("property_id", propertyId)
    .in("status", [...ACTIVE_VIEWING_STATUSES])
    .gte("scheduled_at", from.toISOString())
    .lte("scheduled_at", to.toISOString());

  if (error) throw new Error(error.message);

  const busy: TimeSlot[] = (data ?? []).map((row) => ({
    start: new Date(row.scheduled_at),
    end: new Date(row.ends_at),
  }));

  return nextAvailableSlots(busy, from, 7, limit).map((slot) => ({
    scheduled_at: slot.start.toISOString(),
    ends_at: slot.end.toISOString(),
  }));
}

export function validateLeadCanBeScheduled(lead: Pick<Lead, "phone" | "no_show_count" | "manual_confirmation_required">): string | null {
  if (RULES.viewing.requirePhone && !lead.phone) {
    return "Без телефона показ не ставим. Сначала запросите номер клиента.";
  }

  if (lead.no_show_count >= RULES.viewing.noShowBlockAfter && lead.manual_confirmation_required) {
    return "После 2 no-show подряд нужен ручной допуск владельца.";
  }

  return null;
}
