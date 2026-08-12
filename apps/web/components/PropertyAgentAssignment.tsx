"use client";

import { useState } from "react";
import type { Agent } from "@ai-realtor/shared";

type Props = {
  propertyId: string;
  initialAgentId: string | null;
  agents: Agent[];
};

export function PropertyAgentAssignment({ propertyId, initialAgentId, agents }: Props) {
  const [assignedAgentId, setAssignedAgentId] = useState(initialAgentId ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function updateAssignment(nextValue: string) {
    const previous = assignedAgentId;
    setAssignedAgentId(nextValue);
    setBusy(true);
    setMessage(null);

    try {
      const response = await fetch(`/api/properties/${propertyId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assigned_agent_id: nextValue || null }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.message ?? "Не удалось назначить агента");
      setAssignedAgentId(body.data.property.assigned_agent_id ?? "");
      setMessage("Агент объекта обновлён.");
    } catch (error) {
      setAssignedAgentId(previous);
      setMessage(error instanceof Error ? error.message : "Не удалось назначить агента");
    } finally {
      setBusy(false);
    }
  }

  const assigned = agents.find((agent) => agent.id === assignedAgentId);

  return (
    <section className="card">
      <div className="label">AI-агент объекта</div>
      <h2 className="mt-2 text-xl font-semibold tracking-tight">Цифровой риелтор по умолчанию</h2>
      <p className="mt-2 text-sm text-muted">
        Лиды без отдельного назначения будут использовать personality этого агента при генерации AI-ответов.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <select
          value={assignedAgentId}
          disabled={busy}
          onChange={(event) => updateAssignment(event.target.value)}
          className="input"
        >
          <option value="">Без агента по умолчанию</option>
          {agents.map((agent) => (
            <option key={agent.id} value={agent.id}>
              {agent.name} · {agent.specialization}
            </option>
          ))}
        </select>
        <span className="text-sm text-muted">
          {busy ? "Сохраняем…" : assigned ? `${assigned.name} · ${assigned.status}` : "не назначен"}
        </span>
      </div>
      {message ? <p className="mt-3 text-sm text-muted">{message}</p> : null}
    </section>
  );
}
