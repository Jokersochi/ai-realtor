"use client";

"use client";

import { ErrorState } from "@/components/ErrorState";

export default function DashboardError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="space-y-8">
      <header className="max-w-3xl">
        <h1 className="text-3xl font-semibold tracking-tight">Dashboard владельца</h1>
      </header>
      <ErrorState
        title="Не удалось загрузить dashboard"
        description={error.message}
        action={{ label: "Повторить", onClick: () => reset() }}
      />
    </div>
  );
}
