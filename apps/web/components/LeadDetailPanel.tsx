"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Lead, LeadMessage, LeadStatus, Viewing } from "@ai-realtor/shared";
import { StatusBadge } from "./StatusBadge";
import { TemperatureBadge } from "./TemperatureBadge";

const LEAD_STATUSES: LeadStatus[] = [
  "new",
  "in_conversation",
  "awaiting_phone",
  "viewing_requested",
  "viewing_scheduled",
  "viewing_confirmed",
  "viewing_done",
  "paused",
  "escalated",
  "closed",
];

type LeadWithProperty = Lead & {
  properties?: {
    title: string | null;
    address: string | null;
    price_listing: number | string | null;
  } | null;
};

type LeadDetailPanelProps = {
  lead: LeadWithProperty;
  messages: LeadMessage[];
  viewings: Viewing[];
};

type Notice = {
  tone: "success" | "error";
  text: string;
} | null;

export function LeadDetailPanel({ lead: initialLead, messages, viewings }: LeadDetailPanelProps) {
  const router = useRouter();
  const [lead, setLead] = useState(initialLead);
  const [selectedStatus, setSelectedStatus] = useState<LeadStatus>(initialLead.status);
  const [pendingAction, setPendingAction] = useState<"status" | "escalate" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const classifications = useMemo(
    () =>
      messages
        .map((message) => ({
          id: message.id,
          created_at: message.created_at,
          direction: message.direction,
          classification: readClassification(message.metadata_json),
        }))
        .filter((entry) => entry.classification !== null),
    [messages],
  );

  async function updateStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPendingAction("status");
    setNotice(null);

    try {
      const response = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: selectedStatus }),
      });
      const payload = await readPayload(response);
      if (!response.ok) throw new Error(readError(payload, "Не удалось обновить статус лида."));

      const nextLead = readLead(payload);
      setLead((current) => ({ ...current, ...(nextLead ?? {}), status: nextLead?.status ?? selectedStatus }));
      setNotice({ tone: "success", text: "Статус лида обновлён." });
      router.refresh();
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Не удалось обновить статус лида." });
    } finally {
      setPendingAction(null);
    }
  }

  async function escalateToOwner() {
    setPendingAction("escalate");
    setNotice(null);

    try {
      const response = await fetch(`/api/leads/${lead.id}/escalate`, { method: "POST" });
      const payload = await readPayload(response);
      if (!response.ok) {
        throw new Error(
          readError(
            payload,
            response.status === 404
              ? "Endpoint ручной эскалации пока недоступен: /api/leads/[id]/escalate."
              : "Не удалось эскалировать лида владельцу.",
          ),
        );
      }

      const nextLead = readLead(payload);
      setLead((current) => ({ ...current, ...(nextLead ?? {}), escalated_to_owner: true }));
      if (nextLead?.status) setSelectedStatus(nextLead.status);
      setNotice({ tone: "success", text: "Лид отправлен владельцу." });
      router.refresh();
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Не удалось эскалировать лида." });
    } finally {
      setPendingAction(null);
    }
  }

  const property = lead.properties;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="space-y-6">
        <div className="card">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="label">Клиент</div>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight">{lead.name ?? "Без имени"}</h1>
              <div className="mt-2 flex flex-wrap gap-2">
                <TemperatureBadge temperature={lead.temperature} />
                <StatusBadge status={lead.status} />
                {lead.escalated_to_owner ? (
                  <span className="inline-flex rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-900">
                    у владельца
                  </span>
                ) : (
                  <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-800">
                    AI ведёт
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              className="btn-primary w-full sm:w-auto"
              onClick={escalateToOwner}
              disabled={lead.escalated_to_owner || pendingAction !== null}
            >
              {pendingAction === "escalate" ? "Отправляем..." : "Эскалировать владельцу"}
            </button>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Info label="Телефон" value={lead.phone ?? "нужно запросить"} />
            <Info label="Источник" value={`${lead.source} / ${lead.channel}`} />
            <Info label="No-show" value={lead.no_show_count.toString()} />
            <Info label="Ручной допуск" value={lead.manual_confirmation_required ? "требуется" : "не требуется"} />
          </div>

          {property ? (
            <div className="mt-6 rounded-lg border border-black/10 bg-black/[0.02] p-4">
              <div className="label">Объект</div>
              <div className="mt-2 text-sm font-medium">{property.title ?? "Объект без названия"}</div>
              <div className="mt-1 text-sm text-muted">{property.address ?? "Адрес не указан"}</div>
              {property.price_listing ? (
                <div className="mt-2 text-sm">{formatMoney(property.price_listing)}</div>
              ) : null}
            </div>
          ) : null}
        </div>

        <section className="card">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="label">Ручное управление</div>
              <h2 className="mt-2 text-xl font-semibold tracking-tight">Статус лида</h2>
            </div>
            <form className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row" onSubmit={updateStatus}>
              <select
                className="input sm:w-56"
                value={selectedStatus}
                onChange={(event) => setSelectedStatus(event.target.value as LeadStatus)}
              >
                {LEAD_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="btn-primary"
                disabled={pendingAction !== null || selectedStatus === lead.status}
              >
                {pendingAction === "status" ? "Сохраняем..." : "Сохранить"}
              </button>
            </form>
          </div>
          {notice ? (
            <div
              className={`mt-4 rounded-lg border p-3 text-sm ${
                notice.tone === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                  : "border-red-200 bg-red-50 text-red-950"
              }`}
            >
              {notice.text}
            </div>
          ) : null}
        </section>

        <section className="card">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="label">История</div>
              <h2 className="mt-2 text-xl font-semibold tracking-tight">Сообщения</h2>
            </div>
            <div className="text-sm text-muted">{messages.length}</div>
          </div>
          {messages.length === 0 ? (
            <p className="mt-4 text-sm text-muted">Сообщений пока нет.</p>
          ) : (
            <div className="mt-5 space-y-3">
              {messages.map((message) => (
                <article key={message.id} className="rounded-lg border border-black/10 p-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-800">
                        {message.direction}
                      </span>
                      {message.ai_generated ? (
                        <span className="inline-flex rounded-full bg-blue-100 px-2.5 py-1 text-xs font-medium text-blue-900">
                          AI
                        </span>
                      ) : null}
                      <span className="text-xs text-muted">{message.channel}</span>
                    </div>
                    <time className="text-xs text-muted">{formatDateTime(message.created_at)}</time>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6">{message.message_text}</p>
                  {hasMetadata(message.metadata_json) ? (
                    <details className="mt-3 rounded-lg bg-black/[0.03] p-3 text-xs">
                      <summary className="cursor-pointer font-medium">metadata</summary>
                      <pre className="mt-3 overflow-x-auto whitespace-pre-wrap break-words">
                        {JSON.stringify(message.metadata_json, null, 2)}
                      </pre>
                    </details>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
      </section>

      <aside className="space-y-6">
        <section className="card">
          <div className="label">Классификация</div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight">AI metadata</h2>
          {classifications.length === 0 ? (
            <p className="mt-4 text-sm leading-6 text-muted">
              Классификация появится после входящего сообщения с metadata_json.classification.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {classifications.map((entry) => {
                const reasons = readReasons(entry.classification);
                return (
                  <div key={entry.id} className="rounded-lg border border-black/10 p-4">
                    <div className="text-xs text-muted">{formatDateTime(entry.created_at)} · {entry.direction}</div>
                    <div className="mt-3 grid gap-3">
                      <Info label="Температура" value={stringValue(entry.classification?.temperature)} />
                      <Info label="Статус" value={stringValue(entry.classification?.status)} />
                      <Info
                        label="Эскалация"
                        value={entry.classification?.should_escalate_to_owner === true ? "да" : "нет"}
                      />
                    </div>
                    {reasons.length > 0 ? (
                      <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-muted">
                        {reasons.map((reason, index) => (
                          <li key={`${entry.id}-${index}`}>{String(reason)}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card">
          <div className="label">Показы</div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight">Слоты лида</h2>
          {viewings.length === 0 ? (
            <p className="mt-4 text-sm leading-6 text-muted">Для этого лида показы пока не назначены.</p>
          ) : (
            <div className="mt-5 space-y-3">
              {viewings.map((viewing) => (
                <div key={viewing.id} className="rounded-lg border border-black/10 p-4">
                  <div className="text-sm font-semibold">
                    {formatDateTime(viewing.scheduled_at)}
                    {" - "}
                    {formatTime(viewing.ends_at)}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <StatusBadge status={viewing.status} />
                    {viewing.no_show_flag ? (
                      <span className="inline-flex rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-900">
                        no-show
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-3 text-xs leading-5 text-muted">
                    confirmation: {viewing.confirmation_status}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="mt-1 break-words text-sm font-medium">{value}</div>
    </div>
  );
}

function readClassification(metadata: Record<string, unknown>) {
  const classification = metadata.classification;
  if (!classification || typeof classification !== "object" || Array.isArray(classification)) return null;
  return classification as {
    temperature?: unknown;
    status?: unknown;
    should_escalate_to_owner?: unknown;
    reasons?: unknown;
  };
}

function readReasons(classification: { reasons?: unknown } | null) {
  return Array.isArray(classification?.reasons) ? classification.reasons : [];
}

function hasMetadata(metadata: Record<string, unknown>) {
  return Object.keys(metadata ?? {}).length > 0;
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : "—";
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function formatMoney(value: number | string) {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

async function readPayload(response: Response) {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text };
  }
}

function readError(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (typeof record.message === "string") return record.message;
    if (typeof record.error === "string") return record.error;
  }
  return fallback;
}

function readLead(payload: unknown): Partial<Lead> | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (record.lead && typeof record.lead === "object") return record.lead as Partial<Lead>;
  if (record.data && typeof record.data === "object") {
    const data = record.data as Record<string, unknown>;
    if (data.lead && typeof data.lead === "object") return data.lead as Partial<Lead>;
  }
  return null;
}
