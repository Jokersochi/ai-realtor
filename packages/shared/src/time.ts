import { RULES } from "./rules";

export type TimeSlot = { start: Date; end: Date };

export function hhmmToMinutes(hhmm: string): number {
  const [hours, minutes] = hhmm.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function minutesBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 60_000);
}

export function buildSlotEnd(start: Date): Date {
  return new Date(start.getTime() + RULES.viewing.slotMinutes * 60_000);
}

export function isAtLeastMinLeadTime(start: Date, now = new Date()): boolean {
  return start.getTime() - now.getTime() >= RULES.viewing.minLeadHours * 3_600_000;
}

export function hasRequiredSlotDuration(start: Date, end: Date): boolean {
  return minutesBetween(start, end) === RULES.viewing.slotMinutes;
}

export function isWithinViewingWindow(start: Date, end: Date): boolean {
  const startParts = zonedTimeParts(start, RULES.timezone);
  const endParts = zonedTimeParts(end, RULES.timezone);
  const startMinutes = startParts.hours * 60 + startParts.minutes;
  const endMinutes = endParts.hours * 60 + endParts.minutes;
  return (
    startParts.dateKey === endParts.dateKey &&
    startMinutes >= hhmmToMinutes(RULES.viewing.windowStart) &&
    endMinutes <= hhmmToMinutes(RULES.viewing.windowEnd)
  );
}

export function candidateSlots(date: Date, now = new Date()): TimeSlot[] {
  const windowStart = hhmmToMinutes(RULES.viewing.windowStart);
  const windowEnd = hhmmToMinutes(RULES.viewing.windowEnd);
  const slots: TimeSlot[] = [];

  for (let minute = windowStart; minute + RULES.viewing.slotMinutes <= windowEnd; minute += RULES.viewing.slotMinutes) {
    const start = dateInTimezoneWithMinutes(date, minute, RULES.timezone);
    const end = buildSlotEnd(start);
    if (!isAtLeastMinLeadTime(start, now)) continue;
    slots.push({ start, end });
  }

  return slots;
}

export function filterFreeSlots(candidates: TimeSlot[], busy: TimeSlot[]): TimeSlot[] {
  return candidates.filter((slot) => !busy.some((booked) => slot.start < booked.end && booked.start < slot.end));
}

export function nextAvailableSlots(
  busy: TimeSlot[],
  now = new Date(),
  daysAhead = 7,
  limit = 3,
): TimeSlot[] {
  const result: TimeSlot[] = [];
  for (let dayOffset = 0; dayOffset < daysAhead && result.length < limit; dayOffset += 1) {
    const day = new Date(now);
    day.setDate(now.getDate() + dayOffset);
    const free = filterFreeSlots(candidateSlots(day, now), busy);
    for (const slot of free) {
      result.push(slot);
      if (result.length >= limit) break;
    }
  }
  return result;
}

function zonedTimeParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return {
    dateKey: `${get("year")}-${get("month")}-${get("day")}`,
    hours: Number(get("hour")),
    minutes: Number(get("minute")),
  };
}

function dateInTimezoneWithMinutes(date: Date, minutesFromStartOfDay: number, timeZone: string): Date {
  const parts = zonedTimeParts(date, timeZone);
  const [year, month, day] = parts.dateKey.split("-").map(Number);
  const utcGuess = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, 0, minutesFromStartOfDay, 0, 0));
  const guessParts = zonedTimeParts(utcGuess, timeZone);
  let offsetMinutes =
    (guessParts.hours * 60 + guessParts.minutes) -
    (utcGuess.getUTCHours() * 60 + utcGuess.getUTCMinutes());
  if (guessParts.dateKey > parts.dateKey) offsetMinutes += 24 * 60;
  if (guessParts.dateKey < parts.dateKey) offsetMinutes -= 24 * 60;
  return new Date(utcGuess.getTime() - offsetMinutes * 60_000);
}
