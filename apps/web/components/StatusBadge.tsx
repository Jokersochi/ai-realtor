import type { LeadStatus, ViewingStatus } from "@ai-realtor/shared";

const STATUS_CLASS: Record<string, string> = {
  new: "bg-slate-100 text-slate-800",
  in_conversation: "bg-blue-100 text-blue-900",
  awaiting_phone: "bg-amber-100 text-amber-900",
  viewing_requested: "bg-emerald-100 text-emerald-900",
  viewing_scheduled: "bg-emerald-100 text-emerald-900",
  viewing_confirmed: "bg-green-100 text-green-900",
  viewing_done: "bg-zinc-100 text-zinc-900",
  paused: "bg-stone-100 text-stone-800",
  escalated: "bg-red-100 text-red-900",
  closed: "bg-black text-white",
  requested: "bg-blue-100 text-blue-900",
  awaiting_confirmation: "bg-amber-100 text-amber-900",
  confirmed: "bg-green-100 text-green-900",
  completed: "bg-zinc-100 text-zinc-900",
  cancelled: "bg-stone-100 text-stone-800",
  no_show: "bg-red-100 text-red-900",
};

export function StatusBadge({ status }: { status: LeadStatus | ViewingStatus | string }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_CLASS[status] ?? "bg-slate-100"}`}>
      {status}
    </span>
  );
}
