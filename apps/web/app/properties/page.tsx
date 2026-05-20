import Link from "next/link";
import { ErrorState } from "@/components/ErrorState";
import { PropertyList } from "@/components/PropertyList";
import { isOwnerAuthConfigured, userClient } from "@/lib/supabase-server";
import type { Property } from "@ai-realtor/shared";

export const dynamic = "force-dynamic";

export default async function PropertiesPage() {
  if (!isOwnerAuthConfigured()) {
    return (
      <ErrorState
        title="Supabase не настроен"
        description="Объекты загружаются из Supabase. Заполните .env.local и примените seed."
      />
    );
  }

  const sb = await userClient();
  const { data = [], error } = await sb
    .from("properties")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) {
    return <ErrorState title="Не удалось загрузить объекты" description={error.message} />;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Объекты</h1>
          <p className="mt-2 text-sm text-muted">v1 оптимизирована под один пилотный объект, но CRUD уже готов.</p>
        </div>
        <Link className="btn-primary" href="/properties/new">Новый объект</Link>
      </header>
      <PropertyList properties={(data ?? []) as Property[]} />
    </div>
  );
}
