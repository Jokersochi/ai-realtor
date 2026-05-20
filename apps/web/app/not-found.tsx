import Link from "next/link";

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col justify-center">
      <div className="card">
        <div className="label">404</div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Раздел не найден</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          В текущей версии доступны dashboard владельца, объекты, лиды, показы и настройки.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link className="btn-primary" href="/dashboard">
            Dashboard
          </Link>
          <Link className="btn-ghost" href="/leads">
            Лиды
          </Link>
        </div>
      </div>
    </div>
  );
}
