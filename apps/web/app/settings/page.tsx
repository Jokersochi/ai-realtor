import { formatRub, RULES } from "@ai-realtor/shared";

export default function SettingsPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Настройки v1</h1>
        <p className="mt-2 text-sm text-muted">
          Жёсткие правила MVP закреплены в shared-слое и проверяются перед записью в БД.
        </p>
      </header>

      <section className="card space-y-3 text-sm">
        <div className="flex justify-between gap-4">
          <span className="text-muted">Цена объявления</span>
          <span>{formatRub(RULES.price.listingRub)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted">Минимальная цена</span>
          <span>{formatRub(RULES.price.floorRub)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted">Окно показов</span>
          <span>{RULES.viewing.windowStart}-{RULES.viewing.windowEnd}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted">Длительность слота</span>
          <span>{RULES.viewing.slotMinutes} минут</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted">Минимум до записи</span>
          <span>{RULES.viewing.minLeadHours} часа</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-muted">Блок после no-show</span>
          <span>{RULES.viewing.noShowBlockAfter} подряд</span>
        </div>
      </section>

      <section className="card text-sm leading-6 text-muted">
        Auth/RLS baseline включён в миграции. Owner UI защищён Supabase Auth; service role используется только
        для trusted automation/webhook маршрутов.
      </section>
    </div>
  );
}
