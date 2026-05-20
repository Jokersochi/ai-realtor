import type { LeadTemperature } from "@ai-realtor/shared";

const TEMPERATURE_CLASS: Record<LeadTemperature, string> = {
  cold: "bg-slate-100 text-slate-800",
  warm: "bg-amber-100 text-amber-900",
  hot: "bg-red-100 text-red-900",
};

export function TemperatureBadge({ temperature }: { temperature: LeadTemperature }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${TEMPERATURE_CLASS[temperature]}`}>
      {temperature}
    </span>
  );
}
