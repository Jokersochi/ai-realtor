import Link from "next/link";
import { notFound } from "next/navigation";
import { ErrorState } from "@/components/ErrorState";
import { PropertyAgentAssignment } from "@/components/PropertyAgentAssignment";
import { PropertyForm } from "@/components/PropertyForm";
import { isOwnerAuthConfigured, userClient } from "@/lib/supabase-server";
import { formatRub, type Agent, type Property } from "@ai-realtor/shared";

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
  const [propertyResult, agentsResult] = await Promise.all([
    sb.from("properties").select("*").eq("id", id).maybeSingle(),
    sb.from("agents").select("*").order("name", { ascending: true }),
  ]);

  if (propertyResult.error) {
    return <ErrorState title="Не удалось загрузить объект" description={propertyResult.error.message} />;
  }
  if (agentsResult.error) {
    return <ErrorState title="Не удалось загрузить AI-агентов" description={agentsResult.error.message} />;
  }
  if (!propertyResult.data) notFound();

  const property = propertyResult.data as Property;
  const agents = (agentsResult.data ?? []) as Agent[];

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
      <PropertyAgentAssignment
        propertyId={property.id}
        initialAgentId={property.assigned_agent_id}
        agents={agents}
      />
      <PropertyForm property={property} />
    </div>
  );
}
