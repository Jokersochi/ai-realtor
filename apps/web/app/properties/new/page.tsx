import { PropertyForm } from "@/components/PropertyForm";

export default function NewPropertyPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Новый объект</h1>
        <p className="mt-2 text-sm text-muted">AI отвечает только по данным из passport_json, поэтому неизвестные поля оставляйте пустыми.</p>
      </header>
      <PropertyForm />
    </div>
  );
}
