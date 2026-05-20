import Link from "next/link";
import { formatRub, type Property } from "@ai-realtor/shared";
import { EmptyState } from "./EmptyState";

export function PropertyList({ properties }: { properties: Property[] }) {
  if (properties.length === 0) {
    return (
      <EmptyState
        title="Объектов нет"
        description="Создайте пилотный объект или примените seed, чтобы AI Realtor начал принимать лиды."
      />
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {properties.map((property) => (
        <Link key={property.id} href={`/properties/${property.id}`} className="card block hover:border-accent">
          <div className="text-lg font-semibold">{property.title}</div>
          <div className="mt-2 text-sm text-muted">{property.address}</div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <div className="label">Цена</div>
              <div className="mt-1 font-medium">{formatRub(property.price_listing)}</div>
            </div>
            <div>
              <div className="label">Floor</div>
              <div className="mt-1 font-medium">{formatRub(property.price_floor)}</div>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}
