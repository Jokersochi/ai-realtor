"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LeadStatus, LeadTemperature, Viewing, ViewingStatus } from "@ai-realtor/shared";
import { EmptyState } from "./EmptyState";
import { StatusBadge } from "./StatusBadge";
import { TemperatureBadge } from "./TemperatureBadge";

type ViewingWithLead = Viewing & {
  leads?: {
    name: string | null;
    phone: string | null;
    temperature?: LeadTemperature | null;
    status?: LeadStatus | null;
  } | null;
};

type ViewingAction = "confirm" | "cancel" | "complete" | "no_show";

type Notice = {
  tone: "success" | "error";
  text: string;
} | null;

export function ViewingActionsList({ viewings: initialViewings }: { viewings: ViewingWithLead[] }) {
  const router = useRouter();
  const [viewings, setViewings] = useState(initialViewings);
  const [pending, setPending] = useState<{ id: string; action: ViewingAction } | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    setViewings(initialViewings);
  }, [initialViewings]);

  async function runAction(viewing: ViewingWithLead, action: ViewingAction) {
    setPending({ id: viewing.id, action });
    setNotice(null);

    try {
      const endpointAction = action === "no_show" ? "complete" : action;
      const body = buildActionBody(action);
      const response = await fetch(`/api/viewings/${viewing.id}/${endpointAction}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = await readPayload(response);
      if (!response.ok) throw new Error(readError(payload, "Не удалось обновить показ."));

      const nextViewing = readViewing(payload);
      if (nextViewing) {
        setViewings((current) =>
          current.map((item) => (item.id === viewing.id ? { ...item, ...nextViewing } : item)),
        );
      }
      setNotice({ tone: "success", text: actionSuccessText(action) });
      router.refresh();
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Не удалось обновить показ." });
    } finally {
      setPending(null);
    }
  }

  if (viewings.length === 0) {
    return (
      <EmptyState
        title="Показы не назначены"
        description="Показ можно создать только для лида с телефоном, минимум за 2 часа и строго на 45 минут."
      />
    );
  }

  return (
    <div className="space-y-4">
      {notice ? (
        <div
          className={`rounded-lg border p-3 text-sm ${
            notice.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-950"
              : "border-red-200 bg-red-50 text-red-950"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <div className="grid gap-3">
        {viewings.map((viewing) => (
          <article key={viewing.id} className="card">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="text-base font-semibold">
                  {formatDateTime(viewing.scheduled_at)}
                  {" - "}
                  {formatTime(viewing.ends_at)}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
                  <span>{viewing.leads?.name ?? "Клиент"}</span>
                  <span>·</span>
                  <span>{viewing.leads?.phone ?? "телефон не указан"}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <StatusBadge status={viewing.status} />
                  {viewing.leads?.temperature ? <TemperatureBadge temperature={viewing.leads.temperature} /> : null}
                  {viewing.leads?.status ? <StatusBadge status={viewing.leads.status} /> : null}
                  {viewing.no_show_flag ? (
                    <span className="inline-flex rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-900">
                      no-show
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 text-xs leading-5 text-muted">
                  confirmation: {viewing.confirmation_status}
                  {" · "}
                  <Link href={`/leads/${viewing.lead_id}`} className="font-medium text-ink underline underline-offset-2">
                    открыть лида
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:justify-end">
                <ActionButton
                  action="confirm"
                  label="Confirm"
                  viewing={viewing}
                  pending={pending}
                  disabled={viewing.status === "confirmed" || isClosedStatus(viewing.status)}
                  onRun={runAction}
                />
                <ActionButton
                  action="complete"
                  label="Complete"
                  viewing={viewing}
                  pending={pending}
                  disabled={isClosedStatus(viewing.status)}
                  onRun={runAction}
                />
                <ActionButton
                  action="no_show"
                  label="No-show"
                  viewing={viewing}
                  pending={pending}
                  disabled={isClosedStatus(viewing.status)}
                  onRun={runAction}
                />
                <ActionButton
                  action="cancel"
                  label="Cancel"
                  viewing={viewing}
                  pending={pending}
                  disabled={isClosedStatus(viewing.status)}
                  onRun={runAction}
                />
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function ActionButton({
  action,
  label,
  viewing,
  pending,
  disabled,
  onRun,
}: {
  action: ViewingAction;
  label: string;
  viewing: ViewingWithLead;
  pending: { id: string; action: ViewingAction } | null;
  disabled: boolean;
  onRun: (viewing: ViewingWithLead, action: ViewingAction) => void;
}) {
  const isPending = pending?.id === viewing.id && pending.action === action;

  return (
    <button
      type="button"
      className="btn-ghost min-w-0 disabled:cursor-not-allowed disabled:opacity-50"
      disabled={disabled || pending !== null}
      onClick={() => onRun(viewing, action)}
    >
      {isPending ? "..." : label}
    </button>
  );
}

function buildActionBody(action: ViewingAction) {
  if (action === "complete") return { no_show: false };
  if (action === "no_show") return { no_show: true };
  if (action === "cancel") return { reason: "owner_action" };
  return null;
}

function actionSuccessText(action: ViewingAction) {
  if (action === "confirm") return "Показ подтверждён.";
  if (action === "complete") return "Показ завершён.";
  if (action === "no_show") return "Показ отмечен как no-show.";
  return "Показ отменён.";
}

function isClosedStatus(status: ViewingStatus) {
  return status === "completed" || status === "cancelled" || status === "no_show";
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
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

function readViewing(payload: unknown): Partial<Viewing> | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  if (record.viewing && typeof record.viewing === "object") return record.viewing as Partial<Viewing>;
  if (record.data && typeof record.data === "object") {
    const data = record.data as Record<string, unknown>;
    if (data.viewing && typeof data.viewing === "object") return data.viewing as Partial<Viewing>;
  }
  return null;
}
