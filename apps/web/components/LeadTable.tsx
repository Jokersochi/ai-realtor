import Link from "next/link";
import type { Lead } from "@ai-realtor/shared";
import { EmptyState } from "./EmptyState";
import { StatusBadge } from "./StatusBadge";
import { TemperatureBadge } from "./TemperatureBadge";

export function LeadTable({ leads }: { leads: Lead[] }) {
  if (leads.length === 0) {
    return (
      <EmptyState
        title="Лидов пока нет"
        description="POST /api/leads/inbound примет первое входящее сообщение, классифицирует его и сохранит переписку."
      />
    );
  }

  return (
    <div className="card overflow-x-auto p-0">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="bg-black/5 text-left text-xs uppercase text-muted">
          <tr>
            <th className="p-3">Клиент</th>
            <th>Источник</th>
            <th>Телефон</th>
            <th>Температура</th>
            <th>Статус</th>
            <th>Эскалация</th>
            <th>Последний контакт</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead.id} className="border-t border-black/5">
              <td className="p-3">
                <Link href={`/leads/${lead.id}`} className="font-medium underline-offset-2 hover:underline">
                  {lead.name ?? "Без имени"}
                </Link>
                <div className="max-w-xs truncate text-xs text-muted">{lead.first_message ?? "Сообщение сохранено в истории"}</div>
              </td>
              <td>{lead.source}</td>
              <td>{lead.phone ?? "нужно запросить"}</td>
              <td><TemperatureBadge temperature={lead.temperature} /></td>
              <td><StatusBadge status={lead.status} /></td>
              <td>{lead.escalated_to_owner ? "владелец" : "AI"}</td>
              <td className="text-muted">
                {lead.last_message_at ? new Date(lead.last_message_at).toLocaleString("ru-RU") : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
