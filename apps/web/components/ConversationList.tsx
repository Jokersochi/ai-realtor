"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Agent, Lead } from "@ai-realtor/shared";

type ConversationLead = Lead & {
  properties?: { title: string | null; address: string | null } | null;
};

type LatestMessage = {
  message_text: string;
  direction: string;
  created_at: string;
};

type Props = {
  initialLeads: ConversationLead[];
  agents: Agent[];
  latestMessages: Record<string, LatestMessage>;
};

export function ConversationList({ initialLeads, agents, latestMessages }: Props) {
  const [leads, setLeads] = useState(initialLeads);
  const [query, setQuery] = useState("");
  const [savingLeadId, setSavingLeadId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter((lead) => {
      const latest = latestMessages[lead.id]?.message_text ?? "";
      return [lead.name ?? "", lead.phone ?? "", lead.properties?.title ?? "", latest]
        .some((value) => value.toLowerCase().includes(q));
    });
  }, [leads, latestMessages, query]);

  async function assignAgent(leadId: string, assignedAgentId: string | null) {
    setSavingLeadId(leadId);
    setError(null);
    try {
      const response = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assigned_agent_id: assignedAgentId }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.message ?? "Не удалось назначить агента");
      setLeads((current) =>
        current.map((lead) =>
          lead.id === leadId ? { ...lead, assigned_agent_id: body.data.lead.assigned_agent_id } : lead,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось назначить агента");
    } finally {
      setSavingLeadId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border bg-card p-5">
        <label className="text-sm">
          <span className="mb-2 block font-medium">Поиск переговоров</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Клиент, телефон, объект или последнее сообщение"
            className="w-full rounded-xl border border-border bg-transparent px-4 py-3 outline-none"
          />
        </label>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-sm text-muted">
          Активных переговоров по текущему фильтру нет.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((lead) => {
            const latest = latestMessages[lead.id];
            const assigned = agents.find((agent) => agent.id === lead.assigned_agent_id);
            return (
              <article key={lead.id} className="rounded-2xl border border-border bg-card p-5">
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px_auto] lg:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{lead.name ?? "Без имени"}</h2>
                      <span className="rounded-full border border-border px-2 py-0.5 text-xs">{lead.temperature}</span>
                      <span className="rounded-full border border-border px-2 py-0.5 text-xs">{lead.status}</span>
                    </div>
                    <p className="mt-1 text-sm text-muted">
                      {lead.properties?.title ?? "Объект не указан"}
                      {lead.phone ? ` · ${lead.phone}` : ""}
                    </p>
                    <div className="mt-3 rounded-xl bg-black/[0.03] p-3">
                      {latest ? (
                        <>
                          <div className="text-xs text-muted">
                            {latest.direction} · {new Date(latest.created_at).toLocaleString("ru-RU")}
                          </div>
                          <p className="mt-1 line-clamp-2 text-sm">{latest.message_text}</p>
                        </>
                      ) : (
                        <p className="text-sm text-muted">Сообщений пока нет.</p>
                      )}
                    </div>
                  </div>

                  <label className="text-sm">
                    <span className="mb-2 block text-muted">AI-агент</span>
                    <select
                      value={lead.assigned_agent_id ?? ""}
                      disabled={savingLeadId === lead.id}
                      onChange={(event) => assignAgent(lead.id, event.target.value || null)}
                      className="w-full rounded-xl border border-border bg-transparent px-3 py-3"
                    >
                      <option value="">Не назначен</option>
                      {agents.map((agent) => (
                        <option key={agent.id} value={agent.id}>
                          {agent.name} · {agent.specialization}
                        </option>
                      ))}
                    </select>
                    <span className="mt-2 block text-xs text-muted">
                      {savingLeadId === lead.id
                        ? "Сохраняем…"
                        : assigned
                          ? `${assigned.name} · ${assigned.status}`
                          : "Ручное назначение"}
                    </span>
                  </label>

                  <Link href={`/leads/${lead.id}`} className="btn-primary text-center">
                    Открыть диалог
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
