import { ErrorState } from "@/components/ErrorState";
import { isOwnerAuthConfigured, userClient } from "@/lib/supabase-server";
import type { Agent } from "@ai-realtor/shared";

export const dynamic = "force-dynamic";

export default async function AgentsPage() {
  if (!isOwnerAuthConfigured()) {
    return (
      <ErrorState
        title="Supabase не настроен"
        description="ИИ-агенты хранятся в Supabase. Заполните .env.local и примените миграции."
      />
    );
  }

  const sb = await userClient();
  const { data = [], error } = await sb.from("agents").select("*").order("created_at", { ascending: true });

  if (error) {
    return <ErrorState title="Не удалось загрузить ИИ-агентов" description={error.message} />;
  }

  const agents = (data ?? []) as Agent[];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">ИИ-агенты</h1>
        <p className="mt-2 text-sm text-muted">
          Канонический реестр цифровых риелторов. Данные теперь живут в Supabase, а не в Firestore.
        </p>
      </header>

      {agents.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-sm text-muted">
          Агентов пока нет. Создание доступно через POST /api/agents; UI-форма будет следующим extraction step.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <article key={agent.id} className="rounded-2xl border border-border bg-card p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">{agent.name}</h2>
                  <p className="mt-1 text-sm text-muted">{agent.specialization}</p>
                </div>
                <span className="rounded-full border border-border px-2.5 py-1 text-xs uppercase tracking-wide">
                  {agent.status}
                </span>
              </div>
              <p className="mt-4 text-sm leading-6">{agent.personality}</p>
              <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted">Объекты</dt>
                  <dd className="font-medium">{agent.listings_count}</dd>
                </div>
                <div>
                  <dt className="text-muted">Сделки</dt>
                  <dd className="font-medium">{agent.deals_closed}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
