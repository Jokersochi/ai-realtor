import { AgentManager } from "@/components/AgentManager";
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

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">ИИ-агенты</h1>
        <p className="mt-2 text-sm text-muted">
          Создавайте цифровых риелторов, задавайте специализацию и правила общения. Данные хранятся в Supabase.
        </p>
      </header>
      <AgentManager initialAgents={(data ?? []) as Agent[]} />
    </div>
  );
}
