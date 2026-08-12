import { ConversationList } from "@/components/ConversationList";
import { ErrorState } from "@/components/ErrorState";
import { isOwnerAuthConfigured, userClient } from "@/lib/supabase-server";
import type { Agent, Lead } from "@ai-realtor/shared";

export const dynamic = "force-dynamic";

type ConversationLead = Lead & {
  properties?: { title: string | null; address: string | null } | null;
};

type LatestMessage = {
  message_text: string;
  direction: string;
  created_at: string;
};

export default async function ConversationsPage() {
  if (!isOwnerAuthConfigured()) {
    return (
      <ErrorState
        title="Supabase не настроен"
        description="Переговоры строятся из существующих leads и lead_messages в Supabase."
      />
    );
  }

  const sb = await userClient();
  const [leadsResult, messagesResult, agentsResult] = await Promise.all([
    sb
      .from("leads")
      .select("*, properties(title, address)")
      .neq("status", "closed")
      .order("last_message_at", { ascending: false })
      .limit(200),
    sb
      .from("lead_messages")
      .select("lead_id, message_text, direction, created_at")
      .order("created_at", { ascending: false })
      .limit(1000),
    sb.from("agents").select("*").order("name", { ascending: true }),
  ]);

  if (leadsResult.error) {
    return <ErrorState title="Не удалось загрузить переговоры" description={leadsResult.error.message} />;
  }
  if (messagesResult.error) {
    return <ErrorState title="Не удалось загрузить сообщения" description={messagesResult.error.message} />;
  }
  if (agentsResult.error) {
    return <ErrorState title="Не удалось загрузить AI-агентов" description={agentsResult.error.message} />;
  }

  const latestMessages: Record<string, LatestMessage> = {};
  for (const message of messagesResult.data ?? []) {
    if (!latestMessages[message.lead_id]) {
      latestMessages[message.lead_id] = {
        message_text: message.message_text,
        direction: message.direction,
        created_at: message.created_at,
      };
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Переговоры</h1>
        <p className="mt-2 text-sm text-muted">
          Единый inbox поверх Lead + LeadMessage. Здесь нет отдельной chat-базы: каждый диалог остаётся частью CRM-лида.
        </p>
      </header>
      <ConversationList
        initialLeads={(leadsResult.data ?? []) as ConversationLead[]}
        agents={(agentsResult.data ?? []) as Agent[]}
        latestMessages={latestMessages}
      />
    </div>
  );
}
