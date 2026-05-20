import Link from "next/link";
import { ErrorState } from "@/components/ErrorState";
import { LeadDetailPanel } from "@/components/LeadDetailPanel";
import { isOwnerAuthConfigured, userClient } from "@/lib/supabase-server";
import type { Lead, LeadMessage, Viewing } from "@ai-realtor/shared";

export const dynamic = "force-dynamic";

type LeadWithProperty = Lead & {
  properties?: {
    title: string | null;
    address: string | null;
    price_listing: number | string | null;
  } | null;
};

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isOwnerAuthConfigured()) {
    return (
      <ErrorState
        title="Supabase не настроен"
        description="Детальная карточка лида требует Supabase: env vars, миграции и seed."
      />
    );
  }

  const sb = await userClient();
  const { id } = await params;
  const [leadResult, messagesResult, viewingsResult] = await Promise.all([
    sb
      .from("leads")
      .select("*, properties(title, address, price_listing)")
      .eq("id", id)
      .maybeSingle(),
    sb.from("lead_messages").select("*").eq("lead_id", id).order("created_at", { ascending: true }),
    sb.from("viewings").select("*").eq("lead_id", id).order("scheduled_at", { ascending: true }),
  ]);

  if (leadResult.error) {
    return <ErrorState title="Не удалось загрузить лида" description={leadResult.error.message} />;
  }

  if (!leadResult.data) {
    return <ErrorState title="Лид не найден" description="Проверьте id в адресной строке или вернитесь к списку лидов." />;
  }

  if (messagesResult.error) {
    return <ErrorState title="Не удалось загрузить сообщения" description={messagesResult.error.message} />;
  }

  if (viewingsResult.error) {
    return <ErrorState title="Не удалось загрузить показы лида" description={viewingsResult.error.message} />;
  }

  return (
    <div className="space-y-6">
      <Link href="/leads" className="btn-ghost">
        ← К лидам
      </Link>
      <LeadDetailPanel
        lead={leadResult.data as LeadWithProperty}
        messages={(messagesResult.data ?? []) as LeadMessage[]}
        viewings={(viewingsResult.data ?? []) as Viewing[]}
      />
    </div>
  );
}
