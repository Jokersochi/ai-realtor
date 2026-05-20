"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { PILOT_PROPERTY_PASSPORT, RULES, type Property } from "@ai-realtor/shared";

export function PropertyForm({ property }: { property?: Property }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const passport = property?.passport_json ?? PILOT_PROPERTY_PASSPORT;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError(null);

    const form = new FormData(event.currentTarget);
    const payload = {
      title: String(form.get("title") ?? ""),
      address: String(form.get("address") ?? ""),
      price_listing: Number(form.get("price_listing")),
      price_floor: Number(form.get("price_floor")),
      passport_json: {
        type: "apartment",
        rooms: nullableNumber(form.get("rooms")),
        area: nullableNumber(form.get("area")),
        floor: nullableNumber(form.get("floor")),
        renovation: nullableString(form.get("renovation")),
        documents: String(form.get("documents") ?? ""),
        description: String(form.get("description") ?? ""),
      },
    };

    const response = await fetch(property ? `/api/properties/${property.id}` : "/api/properties", {
      method: property ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    setIsSaving(false);

    if (!response.ok) {
      setError(result.error ?? "Не удалось сохранить объект");
      return;
    }

    const propertyId = result.data?.property?.id ?? result.property?.id;
    router.push(`/properties/${propertyId}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="card max-w-3xl space-y-5">
      {error ? <div className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</div> : null}

      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-2">
          <span className="label">Название</span>
          <input className="input" name="title" defaultValue={property?.title ?? "Квартира, пилотный объект"} required />
        </label>
        <label className="space-y-2">
          <span className="label">Адрес</span>
          <input className="input" name="address" defaultValue={property?.address ?? "demo address"} required />
        </label>
        <label className="space-y-2">
          <span className="label">Цена объявления</span>
          <input className="input" name="price_listing" type="number" defaultValue={property?.price_listing ?? RULES.price.listingRub} required />
        </label>
        <label className="space-y-2">
          <span className="label">Минимальная цена</span>
          <input className="input" name="price_floor" type="number" defaultValue={property?.price_floor ?? RULES.price.floorRub} required />
        </label>
        <label className="space-y-2">
          <span className="label">Комнат</span>
          <input className="input" name="rooms" type="number" defaultValue={passport.rooms ?? ""} placeholder="неизвестно" />
        </label>
        <label className="space-y-2">
          <span className="label">Площадь</span>
          <input className="input" name="area" type="number" defaultValue={passport.area ?? ""} placeholder="неизвестно" />
        </label>
        <label className="space-y-2">
          <span className="label">Этаж</span>
          <input className="input" name="floor" type="number" defaultValue={passport.floor ?? ""} placeholder="неизвестно" />
        </label>
        <label className="space-y-2">
          <span className="label">Ремонт</span>
          <input className="input" name="renovation" defaultValue={passport.renovation ?? ""} placeholder="неизвестно" />
        </label>
      </div>

      <label className="block space-y-2">
        <span className="label">Документы</span>
        <input className="input" name="documents" defaultValue={passport.documents} required />
      </label>

      <label className="block space-y-2">
        <span className="label">Описание для AI</span>
        <textarea className="input min-h-28" name="description" defaultValue={passport.description} required />
      </label>

      <button className="btn-primary" disabled={isSaving}>
        {isSaving ? "Сохранение..." : "Сохранить объект"}
      </button>
    </form>
  );
}

function nullableNumber(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim();
  return text ? Number(text) : null;
}

function nullableString(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return text || null;
}
