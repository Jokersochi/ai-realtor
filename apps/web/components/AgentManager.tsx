"use client";

import { FormEvent, useMemo, useState } from "react";
import type { Agent } from "@ai-realtor/shared";

type Props = { initialAgents: Agent[] };

export function AgentManager({ initialAgents }: Props) {
  const [agents, setAgents] = useState(initialAgents);
  const [query, setQuery] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [personality, setPersonality] = useState("");
  const [busy, setBusy] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter((agent) =>
      [agent.name, agent.specialization, agent.personality].some((value) => value.toLowerCase().includes(q)),
    );
  }, [agents, query]);

  async function createAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") ?? "").trim(),
      specialization: specialization.trim(),
      personality: personality.trim(),
    };

    try {
      const response = await fetch("/api/agents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.message ?? "Не удалось создать агента");
      setAgents((current) => [...current, body.data.agent]);
      event.currentTarget.reset();
      setSpecialization("");
      setPersonality("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось создать агента");
    } finally {
      setBusy(false);
    }
  }

  async function suggestPersonality() {
    if (specialization.trim().length < 2) {
      setError("Сначала укажите специализацию агента.");
      return;
    }

    setSuggesting(true);
    setError(null);
    try {
      const response = await fetch("/api/agents/personality-suggestion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          specialization: specialization.trim(),
          current_personality: personality.trim() || undefined,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.message ?? "Не удалось подготовить personality");
      setPersonality(body.data.suggestion);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось подготовить personality");
    } finally {
      setSuggesting(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
          <label className="text-sm">
            <span className="mb-2 block font-medium">Поиск агентов</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Имя, специализация или характер"
              className="w-full rounded-xl border border-border bg-transparent px-4 py-3 outline-none"
            />
          </label>
          <div className="text-sm text-muted">Найдено: {filtered.length}</div>
        </div>
      </section>

      <form onSubmit={createAgent} className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">Новый ИИ-агент</h2>
        <p className="mt-1 text-sm text-muted">
          Создаётся в канонической Supabase-модели. AI-подсказка personality генерируется только на сервере.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="text-sm">
            <span className="mb-2 block">Имя</span>
            <input
              name="name"
              required
              minLength={2}
              maxLength={80}
              className="w-full rounded-xl border border-border bg-transparent px-4 py-3"
            />
          </label>
          <label className="text-sm">
            <span className="mb-2 block">Специализация</span>
            <input
              name="specialization"
              required
              minLength={2}
              maxLength={120}
              value={specialization}
              onChange={(event) => setSpecialization(event.target.value)}
              placeholder="Продажи премиальной недвижимости"
              className="w-full rounded-xl border border-border bg-transparent px-4 py-3"
            />
          </label>
        </div>
        <label className="mt-4 block text-sm">
          <span className="mb-2 block">Personality / правила общения</span>
          <textarea
            name="personality"
            required
            minLength={10}
            maxLength={1200}
            rows={5}
            value={personality}
            onChange={(event) => setPersonality(event.target.value)}
            placeholder="Профессиональный, спокойный, не давит на клиента, уточняет бюджет и сроки..."
            className="w-full rounded-xl border border-border bg-transparent px-4 py-3"
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={suggestPersonality}
            disabled={suggesting || busy}
            className="rounded-xl border border-border px-4 py-3 text-sm font-medium disabled:opacity-50"
          >
            {suggesting ? "AI подбирает…" : "Предложить personality с AI"}
          </button>
          <button
            disabled={busy || suggesting}
            className="rounded-xl bg-black px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy ? "Создание…" : "Создать агента"}
          </button>
        </div>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      </form>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-sm text-muted">
          По заданным условиям агентов нет.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((agent) => (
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
                <div><dt className="text-muted">Объекты</dt><dd className="font-medium">{agent.listings_count}</dd></div>
                <div><dt className="text-muted">Сделки</dt><dd className="font-medium">{agent.deals_closed}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
