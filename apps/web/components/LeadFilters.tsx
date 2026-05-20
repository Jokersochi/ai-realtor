import Link from "next/link";
import {
  LEAD_OWNER_OPTIONS,
  LEAD_STATUS_OPTIONS,
  LEAD_TEMPERATURE_OPTIONS,
  type LeadFilterState,
} from "@/lib/lead-filters";

const OWNER_LABELS: Record<(typeof LEAD_OWNER_OPTIONS)[number], string> = {
  all: "Все",
  ai: "AI ведёт",
  owner: "У владельца",
};

export function LeadFilters({
  filters,
  visibleCount,
  totalLoaded,
}: {
  filters: LeadFilterState;
  visibleCount: number;
  totalLoaded: number;
}) {
  return (
    <form action="/leads" className="card grid gap-4 lg:grid-cols-[minmax(180px,1fr)_180px_180px_180px_auto]">
      <label className="block space-y-2">
        <span className="label">Поиск</span>
        <input
          className="input"
          name="q"
          type="search"
          defaultValue={filters.q}
          placeholder="Имя, телефон, источник, сообщение"
        />
      </label>

      <label className="block space-y-2">
        <span className="label">Статус</span>
        <select className="input" name="status" defaultValue={filters.status}>
          <option value="all">Все статусы</option>
          {LEAD_STATUS_OPTIONS.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-2">
        <span className="label">Температура</span>
        <select className="input" name="temperature" defaultValue={filters.temperature}>
          <option value="all">Все</option>
          {LEAD_TEMPERATURE_OPTIONS.map((temperature) => (
            <option key={temperature} value={temperature}>
              {temperature}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-2">
        <span className="label">Ответственный</span>
        <select className="input" name="owner" defaultValue={filters.owner}>
          {LEAD_OWNER_OPTIONS.map((owner) => (
            <option key={owner} value={owner}>
              {OWNER_LABELS[owner]}
            </option>
          ))}
        </select>
      </label>

      <div className="flex items-end gap-2">
        <button type="submit" className="btn-primary">
          Применить
        </button>
        <Link className="btn-ghost" href="/leads">
          Сброс
        </Link>
      </div>

      <div className="text-xs leading-5 text-muted lg:col-span-5">
        Показано {visibleCount} из {totalLoaded}. Поиск выполняется по безопасной локальной выборке текущего списка.
      </div>
    </form>
  );
}
