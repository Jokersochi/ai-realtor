import { ErrorState } from "@/components/ErrorState";
import { ViewingActionsList } from "@/components/ViewingActionsList";
import { isOwnerAuthConfigured, userClient } from "@/lib/supabase-server";
import type { LeadStatus, LeadTemperature, Viewing } from "@ai-realtor/shared";

export const dynamic = "force-dynamic";

type ViewingWithLead = Viewing & {
  leads?: {
    name: string | null;
    phone: string | null;
    temperature?: LeadTemperature | null;
    status?: LeadStatus | null;
  } | null;
};

export default async function ViewingsPage() {
  if (!isOwnerAuthConfigured()) {
    return (
      <ErrorState
        title="Supabase не настроен"
        description="Показы создаются через /api/viewings после настройки Supabase."
      />
    );
  }

  const sb = await userClient();
  const { data = [], error } = await sb
    .from("viewings")
    .select("*, leads(name, phone, temperature, status)")
    .order("scheduled_at", { ascending: true });

  if (error) {
    return <ErrorState title="Не удалось загрузить показы" description={error.message} />;
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Показы</h1>
        <p className="mt-2 text-sm text-muted">
          Подтверждайте, отменяйте и закрывайте показы из одного списка. No-show учитывается в ручном допуске лида.
        </p>
      </header>
      <ViewingActionsList viewings={(data ?? []) as ViewingWithLead[]} />
    </div>
  );
}
