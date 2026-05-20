import type { Viewing } from "@ai-realtor/shared";
import { EmptyState } from "./EmptyState";
import { StatusBadge } from "./StatusBadge";

type ViewingWithLead = Viewing & {
  leads?: { name: string | null; phone: string | null } | null;
};

export function ViewingCalendar({ viewings }: { viewings: ViewingWithLead[] }) {
  if (viewings.length === 0) {
    return (
      <EmptyState
        title="Показы не назначены"
        description="Показ можно создать только для лида с телефоном, минимум за 2 часа и строго на 45 минут."
      />
    );
  }

  return (
    <div className="grid gap-3">
      {viewings.map((viewing) => (
        <div key={viewing.id} className="card flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="text-base font-semibold">
              {new Date(viewing.scheduled_at).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" })}
              {" - "}
              {new Date(viewing.ends_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
            </div>
            <div className="mt-1 text-sm text-muted">
              {viewing.leads?.name ?? "Клиент"} · {viewing.leads?.phone ?? "телефон не указан"}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={viewing.status} />
            {viewing.no_show_flag ? <span className="text-xs text-red-700">no-show</span> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
