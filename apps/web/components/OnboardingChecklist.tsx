"use client";

import { useEffect, useState } from "react";

export type OnboardingHealth = {
  supabase: "ok" | "not_configured" | "error" | "unknown";
  seed: "ok" | "missing" | "unknown";
  openai: "configured" | "not_configured" | "unknown";
  telegram: "configured" | "not_configured" | "unknown";
  n8n: "configured" | "not_configured" | "unknown";
};

type OnboardingKey = keyof OnboardingHealth;
type HealthApiState = "checking" | "ok" | "fallback";

const CHECKS: Array<{
  key: OnboardingKey;
  label: string;
  detail: string;
}> = [
  {
    key: "supabase",
    label: "Supabase configured",
    detail: "URL, anon key и service role доступны приложению.",
  },
  {
    key: "seed",
    label: "Seed exists",
    detail: "Пилотный объект найден в базе.",
  },
  {
    key: "telegram",
    label: "Telegram configured",
    detail: "Bot token и owner chat id готовы для эскалаций.",
  },
  {
    key: "openai",
    label: "OpenAI configured",
    detail: "AI adapter сможет классифицировать и писать ответы.",
  },
  {
    key: "n8n",
    label: "n8n connected",
    detail: "Base URL и webhook secret заданы.",
  },
];

export function OnboardingChecklist({ initialHealth }: { initialHealth: OnboardingHealth }) {
  const [health, setHealth] = useState(initialHealth);
  const [apiState, setApiState] = useState<HealthApiState>("checking");

  useEffect(() => {
    let active = true;

    async function loadHealth() {
      try {
        const response = await fetch("/api/health", { cache: "no-store" });
        if (!response.ok) throw new Error("health_unavailable");
        const payload = await response.json();
        const parsed = parseHealthPayload(payload);
        if (!active) return;
        setHealth((current) => ({ ...current, ...parsed }));
        setApiState("ok");
      } catch {
        if (active) setApiState("fallback");
      }
    }

    loadHealth();

    return () => {
      active = false;
    };
  }, []);

  const completed = CHECKS.filter((check) => isComplete(check.key, health[check.key])).length;

  return (
    <section className="card">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="label">Onboarding</div>
          <h2 className="mt-2 text-xl font-semibold tracking-tight">Checklist запуска</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Минимальные интеграции для рабочего owner flow: база, seed, каналы эскалации, AI и n8n.
          </p>
        </div>
        <div className="rounded-lg border border-black/10 px-3 py-2 text-sm font-medium">
          {completed}/{CHECKS.length}
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {CHECKS.map((check) => {
          const status = health[check.key];
          return (
            <div key={check.key} className="rounded-lg border border-black/10 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{check.label}</div>
                  <p className="mt-2 text-xs leading-5 text-muted">{check.detail}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${statusClass(status)}`}>
                  {statusLabel(status)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 text-xs leading-5 text-muted">
        {apiState === "checking" ? "Health API: проверяем /api/health..." : null}
        {apiState === "ok" ? "Health API: данные обновлены из /api/health." : null}
        {apiState === "fallback" ? "Health API недоступен, показаны локальные проверки dashboard." : null}
      </div>
    </section>
  );
}

function isComplete(key: OnboardingKey, status: OnboardingHealth[OnboardingKey]) {
  if (key === "supabase" || key === "seed") return status === "ok";
  return status === "configured";
}

function statusClass(status: string) {
  if (status === "ok" || status === "configured") return "bg-emerald-100 text-emerald-900";
  if (status === "missing" || status === "not_configured") return "bg-amber-100 text-amber-900";
  if (status === "error") return "bg-red-100 text-red-900";
  return "bg-slate-100 text-slate-800";
}

function statusLabel(status: string) {
  if (status === "ok" || status === "configured") return "готово";
  if (status === "missing") return "нет seed";
  if (status === "not_configured") return "не настроено";
  if (status === "error") return "ошибка";
  return "unknown";
}

function parseHealthPayload(payload: unknown): Partial<OnboardingHealth> {
  if (!payload || typeof payload !== "object") return {};
  const record = payload as Record<string, unknown>;
  const data = record.data && typeof record.data === "object" ? (record.data as Record<string, unknown>) : null;
  const source =
    record.health && typeof record.health === "object"
      ? (record.health as Record<string, unknown>)
      : data?.health && typeof data.health === "object"
        ? (data.health as Record<string, unknown>)
        : data
          ? data
        : record;

  const next: Partial<OnboardingHealth> = {};
  const supabase = parseSupabaseStatus(source.supabase);
  const seed = parseSeedStatus(source.seed);
  const openai = parseConfiguredStatus(source.openai);
  const telegram = parseConfiguredStatus(source.telegram);
  const n8n = parseConfiguredStatus(source.n8n);

  if (supabase) next.supabase = supabase;
  if (seed) next.seed = seed;
  if (openai) next.openai = openai;
  if (telegram) next.telegram = telegram;
  if (n8n) next.n8n = n8n;

  return next;
}

function parseSupabaseStatus(value: unknown) {
  if (value === "ok" || value === "not_configured" || value === "error" || value === "unknown") return value;
  return undefined;
}

function parseSeedStatus(value: unknown) {
  if (value === "ok" || value === "missing" || value === "unknown") return value;
  return undefined;
}

function parseConfiguredStatus(value: unknown) {
  if (value === "configured" || value === "not_configured" || value === "unknown") return value;
  if (value === "ok" || value === "connected") return "configured";
  if (value === "error") return "not_configured";
  return undefined;
}
