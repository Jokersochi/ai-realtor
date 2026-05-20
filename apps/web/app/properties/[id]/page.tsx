import Link from "next/link";
import { notFound } from "next/navigation";
import { ErrorState } from "@/components/ErrorState";
import { PropertyForm } from "@/components/PropertyForm";
import { isOwnerAuthConfigured, userClient } from "@/lib/supabase-server";
import { formatRub, type Property } from "@ai-realtor/shared";

export const dynamic = "force-dynamic";

export default async function PropertyDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isOwnerAuthConfigured()) {
    return (
      <ErrorState
        title="Supabase не настроен"
        description="Объект доступен после настройки env vars и применения seed."
      />
    );
  }

  const sb = await userClient();
  const { id } = await params;
  const { data, error } = await sb
    .from("properties")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) return <ErrorState title="Не удалось загрузить объект" description={error.message} />;
  if (!data) notFound();

  const property = data as Property;

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <Link className="text-sm text-muted hover:text-ink" href="/properties">← все объекты</Link>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">{property.title}</h1>
          <p className="mt-2 text-sm text-muted">
            {property.address} · {formatRub(property.price_listing)} · floor {formatRub(property.price_floor)}
          </p>
        </div>
      </header>
      <PropertyForm property={property} />
    </div>
  );
}
