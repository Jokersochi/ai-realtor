import type { SupabaseClient } from "@supabase/supabase-js";
import type { OwnerSummaryPayload } from "@ai-realtor/shared";
import { getAiBudgetState } from "@/lib/services/ai-cost-service";

export async function buildDailyOwnerSummary(
  sb: SupabaseClient,
  options: { propertyId?: string | null; ownerId?: string | null } = {},
): Promise<OwnerSummaryPayload> {
  const since = new Date();
  since.setHours(0, 0, 0, 0);

  let newLeadsQuery = sb.from("leads").select("*", { count: "exact", head: true });
  let hotLeadsQuery = sb.from("leads").select("*", { count: "exact", head: true }).eq("temperature", "hot");
  let scheduledViewingsQuery = sb.from("viewings").select("*", { count: "exact", head: true });
  let noShowsQuery = sb.from("viewings").select("*", { count: "exact", head: true }).eq("status", "no_show");

  if (options.propertyId) {
    newLeadsQuery = newLeadsQuery.eq("property_id", options.propertyId);
    hotLeadsQuery = hotLeadsQuery.eq("property_id", options.propertyId);
    scheduledViewingsQuery = scheduledViewingsQuery.eq("property_id", options.propertyId);
    noShowsQuery = noShowsQuery.eq("property_id", options.propertyId);
  }

  const [newLeads, hotLeads, scheduledViewings, noShows] = await Promise.all([
    newLeadsQuery.gte("created_at", since.toISOString()),
    hotLeadsQuery.gte("created_at", since.toISOString()),
    scheduledViewingsQuery.gte("scheduled_at", since.toISOString()),
    noShowsQuery.gte("scheduled_at", since.toISOString()),
  ]);

  const budget = options.ownerId
    ? await getAiBudgetState(sb, options.ownerId).catch(() => null)
    : null;
  const hotCount = hotLeads.count ?? 0;
  const budgetText = budget
    ? ` AI сегодня: ${budget.calls_today} выз., ${budget.input_tokens_today + budget.output_tokens_today} токенов, $${budget.daily_cost_usd.toFixed(4)} / $${budget.daily_budget_usd.toFixed(2)}; месяц $${budget.monthly_cost_usd.toFixed(4)} / $${budget.monthly_budget_usd.toFixed(2)}; budget=${budget.reason}.`
    : "";

  return {
    property_id: options.propertyId ?? undefined,
    client_message: `Сегодня: новых лидов ${newLeads.count ?? 0}, горячих ${hotCount}, показов ${scheduledViewings.count ?? 0}, no-show ${noShows.count ?? 0}.${budgetText}`,
    temperature: hotCount > 0 ? "hot" : "warm",
    status: hotCount > 0 ? "escalated" : "in_conversation",
    ai_actions: budget
      ? ["классифицировал входящие", "сохранил переписку", `контроль AI-бюджета: ${budget.reason}`]
      : ["классифицировал входящие", "сохранил переписку", "подготовил короткую сводку"],
    owner_next_action: budget?.blocked
      ? "AI-бюджет исчерпан: автоматизация работает на безопасных rule-fallback ответах; увеличить бюджет только после проверки расходов."
      : hotCount > 0
        ? "Разобрать горячие лиды и подтвердить ближайшие показы."
        : "Проверить, есть ли лиды без телефона.",
    urgency: budget?.blocked || hotCount > 0 ? "high" : "medium",
  };
}
