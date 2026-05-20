import type { Lead, LeadStatus, LeadTemperature } from "@ai-realtor/shared";

export const LEAD_STATUS_OPTIONS: LeadStatus[] = [
  "new",
  "in_conversation",
  "awaiting_phone",
  "viewing_requested",
  "viewing_scheduled",
  "viewing_confirmed",
  "viewing_done",
  "paused",
  "escalated",
  "closed",
];

export const LEAD_TEMPERATURE_OPTIONS: LeadTemperature[] = ["cold", "warm", "hot"];
export const LEAD_OWNER_OPTIONS = ["all", "ai", "owner"] as const;

export type LeadOwnerFilter = (typeof LEAD_OWNER_OPTIONS)[number];

export type LeadFilterState = {
  q: string;
  status: "all" | LeadStatus;
  temperature: "all" | LeadTemperature;
  owner: LeadOwnerFilter;
};

const DEFAULT_FILTERS: LeadFilterState = {
  q: "",
  status: "all",
  temperature: "all",
  owner: "all",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

export function parseLeadFilters(params: RawSearchParams): LeadFilterState {
  return {
    q: normalizeQuery(readParam(params.q)),
    status: parseOption(readParam(params.status), LEAD_STATUS_OPTIONS, DEFAULT_FILTERS.status),
    temperature: parseOption(readParam(params.temperature), LEAD_TEMPERATURE_OPTIONS, DEFAULT_FILTERS.temperature),
    owner: parseOption(readParam(params.owner), LEAD_OWNER_OPTIONS, DEFAULT_FILTERS.owner),
  };
}

export function hasActiveLeadFilters(filters: LeadFilterState): boolean {
  return (
    filters.q.length > 0 ||
    filters.status !== DEFAULT_FILTERS.status ||
    filters.temperature !== DEFAULT_FILTERS.temperature ||
    filters.owner !== DEFAULT_FILTERS.owner
  );
}

export function filterLeadsLocally(leads: Lead[], filters: LeadFilterState): Lead[] {
  if (!filters.q) return leads;
  const query = filters.q.toLocaleLowerCase("ru-RU");
  return leads.filter((lead) => {
    const haystack = [
      lead.name,
      lead.phone,
      lead.external_id,
      lead.source,
      lead.channel,
      lead.first_message,
    ]
      .filter((value): value is string => typeof value === "string" && value.length > 0)
      .join(" ")
      .toLocaleLowerCase("ru-RU");
    return haystack.includes(query);
  });
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function normalizeQuery(value: string | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
}

function parseOption<T extends string, F extends string>(value: string | undefined, options: readonly T[], fallback: F): T | F {
  return options.includes(value as T) ? (value as T) : fallback;
}
