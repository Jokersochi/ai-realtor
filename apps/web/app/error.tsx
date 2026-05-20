"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col justify-center">
      <div className="card">
        <div className="label">Ошибка приложения</div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Не удалось открыть раздел</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Попробуйте обновить данные. Если ошибка повторится, проверьте Supabase, env vars и последние серверные логи.
        </p>
        <div className="mt-5 rounded-lg bg-black/[0.03] p-3 text-xs text-muted">
          {error.digest ? `digest: ${error.digest}` : error.message}
        </div>
        <button type="button" className="btn-primary mt-5" onClick={reset}>
          Повторить
        </button>
      </div>
    </div>
  );
}
