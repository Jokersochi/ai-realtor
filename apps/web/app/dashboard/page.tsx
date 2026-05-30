import { MetricCard } from "@/components/MetricCard";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Dashboard" };
import { OnboardingChecklist, type OnboardingHealth } from "@/components/OnboardingChecklist";
import { RecommendationsPanel } from "@/components/RecommendationsPanel";
import { ErrorState } from "@/components/ErrorState";
import { isOwnerAuthConfigured, isSupabaseConfigured, serviceClient, userClient } from "@/lib/supabase-server";
import { PILOT_PROPERTY_ID, type DashboardMetrics } from "@ai-realtor/shared";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const onboardingHealth = await getOnboardingHealth();

  if (!isOwnerAuthConfigured()) {
    return (
      <div className="space-y-8">
        <DashboardHeader />
        <OnboardingChecklist initialHealth={onboardingHealth} />
        <ErrorState
          title="Supabase не настроен"
        description="Заполните NEXT_PUBLIC_SUPABASE_URL и NEXT_PUBLIC_SUPABASE_ANON_KEY в .env.local, примените миграции и seed."
        />
      </div>
    );
  }

  const metrics = await getMetrics();

  return (
    <div className="space-y-8">
      <DashboardHeader />

      <OnboardingChecklist initialHealth={onboardingHealth} />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Новые лиды" value={metrics.new_leads} hint="Нужно быстро ответить" />
        <MetricCard label="Горячие" value={metrics.hot_leads} hint="Эскалация владельцу" />
        <MetricCard label="Показы" value={metrics.scheduled_viewings} hint="В ближайшем графике" />
        <MetricCard label="Подтверждены" value={metrics.confirmed_viewings} hint="Можно готовить объект" />
        <MetricCard label="No-show" value={metrics.no_show_count} hint="После 2 подряд ручной допуск" />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <RecommendationsPanel title="Conversion hints" items={metrics.conversion_hints} />
        <RecommendationsPanel title="Рекомендации на сегодня" items={metrics.recommendations} />
      </div>
    </div>
  );
}

function DashboardHeader() {
  return (
    <header className="max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight">Dashboard владельца</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Быстрый контроль денег: входящие лиды, горячие клиенты, показы и no-show.
      </p>
    </header>
  );
}

async function getOnboardingHealth(): Promise<OnboardingHealth> {
  const supabaseConfigured = isSupabaseConfigured();
  const health: OnboardingHealth = {
    supabase: supabaseConfigured ? "ok" : "not_configured",
    seed: "unknown",
    openai: process.env.OPENAI_API_KEY ? "configured" : "not_configured",
    telegram:
      process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_OWNER_CHAT_ID ? "configured" : "not_configured",
    n8n: process.env.N8N_BASE_URL && process.env.N8N_WEBHOOK_SECRET ? "configured" : "not_configured",
  };

  if (!supabaseConfigured) return health;

  const { count, error } = await serviceClient()
    .from("properties")
    .select("*", { count: "exact", head: true })
    .eq("id", PILOT_PROPERTY_ID);

  if (error) {
    return { ...health, supabase: "error", seed: "unknown" };
  }

  return { ...health, seed: (count ?? 0) > 0 ? "ok" : "missing" };
}

async function getMetrics(): Promise<DashboardMetrics> {
  const sb = await userClient();
  const now = new Date().toISOString();
  const [newLeads, hotLeads, scheduledViewings, confirmedViewings, noShows] = await Promise.all([
    sb.from("leads").select("*", { count: "exact", head: true }).eq("status", "new"),
    sb.from("leads").select("*", { count: "exact", head: true }).eq("temperature", "hot"),
    sb
      .from("viewings")
      .select("*", { count: "exact", head: true })
      .gte("scheduled_at", now)
      .in("status", ["requested", "awaiting_confirmation", "confirmed"]),
    sb.from("viewings").select("*", { count: "exact", head: true }).gte("scheduled_at", now).eq("status", "confirmed"),
    sb.from("viewings").select("*", { count: "exact", head: true }).eq("status", "no_show"),
  ]);

  return {
    new_leads: newLeads.count ?? 0,
    hot_leads: hotLeads.count ?? 0,
    scheduled_viewings: scheduledViewings.count ?? 0,
    confirmed_viewings: confirmedViewings.count ?? 0,
    no_show_count: noShows.count ?? 0,
    conversion_hints: [
      "Если телефон не указан, AI не ставит показ и сначала просит номер.",
      "Вместо вопроса «когда удобно?» AI предлагает 2-3 конкретных окна.",
      "Документы, бронь, задаток и быстрый выход на сделку уходят владельцу.",
    ],
    recommendations: [
      "Проверьте горячие лиды и ближайшие показы.",
      "За 2 часа до показа добейтесь подтверждения, иначе отменяйте слот.",
      "После показа отправьте follow-up: впечатление, сомнения, safe document pack.",
    ],
  };
}
