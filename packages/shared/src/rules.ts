import type { LeadStatus, LeadTemperature, PropertyPassport } from "./types";

export const PILOT_PROPERTY_ID = "00000000-0000-4000-8000-000000000001";

export const PILOT_PROPERTY_PASSPORT: PropertyPassport = {
  type: "apartment",
  rooms: null,
  area: null,
  floor: null,
  renovation: null,
  documents: "уточнить у владельца",
  description: "Пилотный объект для AI Realtor MVP",
};

export const RULES = {
  price: {
    listingRub: 9_000_000,
    floorRub: 8_500_000,
  },
  viewing: {
    windowStart: "10:00",
    windowEnd: "18:00",
    slotMinutes: 45,
    minLeadHours: 2,
    confirmBeforeHours: 2,
    reminder2hMinutes: 120,
    reminder30mMinutes: 30,
    noShowBlockAfter: 2,
    requirePhone: true,
  },
  timezone: "Europe/Moscow",
} as const;

export const HOT_LEAD_PATTERNS = [
  /показ/i,
  /посмотр(еть|им|ю|ел|ела|еть\?)/i,
  /сегодня.*посмотр/i,
  /завтра.*посмотр/i,
  /можно сегодня посмотреть/i,
  /можно завтра посмотреть/i,
  /документ/i,
  /егрн/i,
  /брон/i,
  /задат/i,
  /аванс/i,
  /быстр(о|ый|ая).*сделк/i,
  /выйти на сделку/i,
] as const;

export const PHONE_PATTERN = /(?:\+7|8)?[\s(-]*\d{3}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}/;

export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const raw = input.match(PHONE_PATTERN)?.[0] ?? input;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("8")) return `+7${digits.slice(1)}`;
  if (digits.length === 11 && digits.startsWith("7")) return `+${digits}`;
  if (digits.length === 10) return `+7${digits}`;
  return null;
}

export function hasPhone(input: string | null | undefined): boolean {
  return normalizePhone(input) !== null;
}

export function classifyByRules(message: string, hasKnownPhone = false): {
  temperature: LeadTemperature;
  status: Extract<LeadStatus, "new" | "in_conversation" | "awaiting_phone" | "viewing_requested" | "escalated">;
  should_escalate_to_owner: boolean;
  reasons: string[];
} {
  const text = message.toLowerCase();
  const reasons: string[] = [];
  const hasMessagePhone = hasPhone(message);
  const phoneAvailable = hasKnownPhone || hasMessagePhone;
  const asksViewing = /показ|посмотр|сегодня|завтра|подъехать|приехать/i.test(message);
  const asksDocs = /документ|егрн|правоустанавлива|обременен|сделк/i.test(message);
  const asksBooking = /брон|задат|аванс|быстр.*сделк|выйти на сделку/i.test(message);
  const belowFloorNegotiation = containsBelowFloorAmount(message);
  const onlyActual = /актуально\??$/i.test(text.trim());
  const discountOnly = /дорого|скидк|уступ|миллион/i.test(text) && !asksViewing && !asksDocs && !asksBooking;

  if (asksDocs) reasons.push("client_asks_documents_or_deal_readiness");
  if (asksBooking) reasons.push("client_asks_booking_deposit_or_fast_close");
  if (asksViewing) reasons.push("client_requests_viewing");
  if (belowFloorNegotiation) reasons.push("client_negotiates_below_price_floor");
  if (phoneAvailable && /следующ|что дальше|перезвон|свяж/i.test(text)) {
    reasons.push("client_left_phone_and_requests_next_step");
  }

  if (asksDocs || asksBooking || belowFloorNegotiation) {
    return {
      temperature: "hot",
      status: "escalated",
      should_escalate_to_owner: true,
      reasons,
    };
  }

  if (asksViewing) {
    return {
      temperature: "hot",
      status: phoneAvailable ? "viewing_requested" : "awaiting_phone",
      should_escalate_to_owner: true,
      reasons,
    };
  }

  if (phoneAvailable && /следующ|что дальше|готов/i.test(text)) {
    return {
      temperature: "hot",
      status: "escalated",
      should_escalate_to_owner: true,
      reasons: reasons.length ? reasons : ["phone_and_next_step_intent"],
    };
  }

  if (discountOnly) {
    return {
      temperature: "warm",
      status: "in_conversation",
      should_escalate_to_owner: false,
      reasons: ["discount_without_viewing_intent"],
    };
  }

  if (onlyActual) {
    return {
      temperature: "warm",
      status: "in_conversation",
      should_escalate_to_owner: false,
      reasons: ["availability_question_only"],
    };
  }

  return {
    temperature: "cold",
    status: "new",
    should_escalate_to_owner: false,
    reasons: ["general_question_without_action"],
  };
}

function containsBelowFloorAmount(message: string): boolean {
  const text = message.replace(PHONE_PATTERN, " ");
  const hasPriceContext = /₽|руб|р\.|миллион|млн|цен|стоим|торг|скид|уступ|предлагаю|куплю|за\s+\d/i.test(text);
  if (!hasPriceContext) return false;

  for (const match of text.matchAll(/(\d[\d\s.,]{2,})\s*(?:₽|руб|р\.|миллион|млн)?/gi)) {
    const raw = match[1]?.replace(/[^\d]/g, "");
    if (!raw) continue;
    let value = Number(raw);
    const full = match[0].toLowerCase();
    if (/млн|миллион/.test(full) && value < 1000) value *= 1_000_000;
    if (Number.isFinite(value) && value >= 100_000 && value < RULES.price.floorRub) return true;
  }
  return false;
}
