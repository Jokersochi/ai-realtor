import { NextRequest } from "next/server";
import type { DashboardMetrics } from "@ai-realtor/shared";
import { PILOT_PROPERTY_ID } from "@ai-realtor/shared";
import { correlationContext } from "@/lib/correlation";
import { jsonOk } from "@/lib/http";
import { requireUserOrAutomation } from "@/lib/supabase-server";

export async function GET(req: NextRequest) {
  const correlation = correlationContext(req);
  const auth = await requireUserOrAutomation(req);
  if (auth.response) return auth.response;
  const sb = auth.sb;
  const now = new Date().toISOString();
  const propertyId =
    req.nextUrl.searchParams.get("property_id") ?? (auth.mode === "automation" ? PILOT_PROPERTY_ID : null);

  const [newLeads, hotLeads, scheduledViewings, confirmedViewings, noShows] = await Promise.all([
    scopedCount(sb.from("leads").select("*", { count: "exact", head: true }).eq("status", "new"), propertyId),
    scopedCount(sb.from("leads").select("*", { count: "exact", head: true }).eq("temperature", "hot"), propertyId),
    scopedCount(
      sb
        .from("viewings")
        .select("*", { count: "exact", head: true })
        .gte("scheduled_at", now)
        .in("status", ["requested", "awaiting_confirmation", "confirmed"]),
      propertyId,
    ),
    scopedCount(
      sb
        .from("viewings")
        .select("*", { count: "exact", head: true })
        .gte("scheduled_at", now)
        .eq("status", "confirmed"),
      propertyId,
    ),
    scopedCount(sb.from("viewings").select("*", { count: "exact", head: true }).eq("status", "no_show"), propertyId),
  ]);

  const metrics: DashboardMetrics = {
    new_leads: newLeads.count ?? 0,
    hot_leads: hotLeads.count ?? 0,
    scheduled_viewings: scheduledViewings.count ?? 0,
    confirmed_viewings: confirmedViewings.count ?? 0,
    no_show_count: noShows.count ?? 0,
    conversion_hints: [
      "Запрашивать телефон до записи на показ.",
      "Предлагать 2-3 конкретных слота вместо открытого вопроса.",
      "Горячие вопросы по документам и быстрой сделке сразу отдавать владельцу.",
    ],
    recommendations: [
      "Проверьте горячие лиды за сегодня.",
      "Подтвердите ближайшие показы за 2 часа до старта.",
      "После показа отправьте короткий follow-up и safe document pack.",
    ],
  };

  return jsonOk({ metrics }, 200, correlation.correlationId);
}

function scopedCount<T extends { eq: (column: string, value: string) => T }>(query: T, propertyId: string | null) {
  return propertyId ? query.eq("property_id", propertyId) : query;
}
