import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { viewingCreateSchema } from "./schemas";
import { RULES } from "./rules";

const leadId = "11111111-1111-4111-8111-111111111111";

function moscowDate(day: number, hour: number, minute = 0): Date {
  return new Date(Date.UTC(2026, 4, day, hour - 3, minute, 0, 0));
}

function viewingPayload(start: Date, end?: Date) {
  return {
    lead_id: leadId,
    scheduled_at: start.toISOString(),
    ...(end ? { ends_at: end.toISOString() } : {}),
  };
}

describe("viewing validation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(moscowDate(4, 9));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts a valid viewing and derives the default slot end", () => {
    const start = moscowDate(5, 12);
    const parsed = viewingCreateSchema.safeParse(viewingPayload(start));

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    expect(parsed.data).toEqual({
      lead_id: leadId,
      scheduled_at: start.toISOString(),
      ends_at: new Date(start.getTime() + RULES.viewing.slotMinutes * 60_000).toISOString(),
    });
  });

  it("rejects slots with a non-standard duration", () => {
    const start = moscowDate(5, 12);
    const end = new Date(start.getTime() + 30 * 60_000);
    const parsed = viewingCreateSchema.safeParse(viewingPayload(start, end));

    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    expect(parsed.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["ends_at"],
          message: `Viewing slot must be exactly ${RULES.viewing.slotMinutes} minutes`,
        }),
      ]),
    );
  });

  it("rejects viewings without the minimum lead time", () => {
    const start = moscowDate(4, 10, 30);
    const parsed = viewingCreateSchema.safeParse(viewingPayload(start));

    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    expect(parsed.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["scheduled_at"],
          message: `Viewing must be scheduled at least ${RULES.viewing.minLeadHours} hours ahead`,
        }),
      ]),
    );
  });

  it("rejects slots that do not fit the viewing window", () => {
    const start = moscowDate(5, 17, 30);
    const parsed = viewingCreateSchema.safeParse(viewingPayload(start));

    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    expect(parsed.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["scheduled_at"],
          message: `Viewing must fit ${RULES.viewing.windowStart}-${RULES.viewing.windowEnd}`,
        }),
      ]),
    );
  });
});
