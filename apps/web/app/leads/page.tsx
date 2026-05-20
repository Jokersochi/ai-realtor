import { ErrorState } from "@/components/ErrorState";
import { LeadTable } from "@/components/LeadTable";
import { isOwnerAuthConfigured, userClient } from "@/lib/supabase-server";
import type { Lead } from "@ai-realtor/shared";

export const dynamic = "force-dynamic";

export default async function LeadsPage() {
  if (!isOwnerAuthConfigured()) {
    return (
      <ErrorState
        title="Supabase не настроен"
        description="Лиды хранятся в Supabase. Заполните env vars и примените миграции."
      />
    );
  }

  const sb = await userClient();
  const { data = [], error } = await sb
    .from("leads")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    return <ErrorState title="Не удалось загрузить лиды" description={error.message} />;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Лиды</h1>
          <p className="mt-2 text-sm text-muted">Pipeline входящих обращений: телефон, температура, статус и эскалация.</p>
        </div>
      </header>
      <LeadTable leads={(data ?? []) as Lead[]} />
    </div>
  );
}
