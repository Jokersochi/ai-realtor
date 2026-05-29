import { describe, expect, it } from "vitest";
import { RULES } from "./rules";
import { nextAvailableSlots, type TimeSlot } from "./time";

function moscowDate(day: number, hour: number, minute = 0): Date {
  return new Date(Date.UTC(2026, 4, day, hour - 3, minute, 0, 0));
}

function slot(day: number, startHour: number, startMinute = 0): TimeSlot {
  const start = moscowDate(day, startHour, startMinute);
  return {
    start,
    end: new Date(start.getTime() + RULES.viewing.slotMinutes * 60_000),
  };
}

describe("viewing slot suggestions", () => {
  it("skips busy slots while respecting lead time and the Moscow viewing window", () => {
    const busy = [slot(4, 12)];
    const now = moscowDate(4, 9, 30);

    const suggestions = nextAvailableSlots(busy, now, 7, 3);

    expect(suggestions.map((suggestion) => suggestion.start.toISOString())).toEqual([
      "2026-05-04T10:00:00.000Z",
      "2026-05-04T10:45:00.000Z",
      "2026-05-04T11:30:00.000Z",
    ]);
    expect(suggestions.map((suggestion) => suggestion.end.toISOString())).toEqual([
      "2026-05-04T10:45:00.000Z",
      "2026-05-04T11:30:00.000Z",
      "2026-05-04T12:15:00.000Z",
    ]);
  });

  it("rolls forward to the next day when same-day slots are outside the lead-time window", () => {
    const now = moscowDate(4, 16, 30);

    const suggestions = nextAvailableSlots([], now, 7, 2);

    expect(suggestions.map((suggestion) => suggestion.start.toISOString())).toEqual([
      "2026-05-05T07:00:00.000Z",
      "2026-05-05T07:45:00.000Z",
    ]);
  });
});
