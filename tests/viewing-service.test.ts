import { describe, expect, it } from "vitest";
import { validateLeadCanBeScheduled } from "@/lib/schedule";
import { completeViewing, createViewing } from "@/lib/services/viewing-service";

function completionClient(currentNoShowCount: number) {
  const updates: Array<{
    table: string;
    payload: Record<string, unknown>;
    filters: Record<string, string>;
  }> = [];

  const sb = {
    from(table: string) {
      const filters: Record<string, string> = {};

      return {
        update(payload: Record<string, unknown>) {
          updates.push({ table, payload, filters });
          return this;
        },
        select() {
          return this;
        },
        eq(column: string, value: string) {
          filters[column] = value;
          return this;
        },
        async single() {
          if (table === "viewings") {
            return { data: { id: "viewing-1", lead_id: "lead-1" }, error: null };
          }

          return { data: { no_show_count: currentNoShowCount }, error: null };
        },
      };
    },
  };

  return { sb, updates };
}

function creationClient(lead: Record<string, unknown> | null) {
  const inserts: Array<{
    table: string;
    payload: Record<string, unknown>;
  }> = [];
  const updates: Array<{
    table: string;
    payload: Record<string, unknown>;
    filters: Record<string, string>;
  }> = [];

  const sb = {
    from(table: string) {
      const filters: Record<string, string> = {};

      return {
        select() {
          return this;
        },
        eq(column: string, value: string) {
          filters[column] = value;
          return this;
        },
        insert(payload: Record<string, unknown>) {
          inserts.push({ table, payload });
          return this;
        },
        update(payload: Record<string, unknown>) {
          updates.push({ table, payload, filters });
          return this;
        },
        async maybeSingle() {
          return { data: lead, error: null };
        },
        async single() {
          return {
            data: {
              id: "viewing-1",
              lead_id: lead?.id,
              property_id: lead?.property_id,
            },
            error: null,
          };
        },
      };
    },
  };

  return { sb, inserts, updates };
}

describe("viewing scheduling business gates", () => {
  it("blocks viewing creation until the lead has a phone", () => {
    expect(
      validateLeadCanBeScheduled({
        phone: null,
        no_show_count: 0,
        manual_confirmation_required: false,
      }),
    ).toMatch(/телефона/);
  });

  it("blocks scheduling after two no-shows when owner confirmation is required", () => {
    expect(
      validateLeadCanBeScheduled({
        phone: "+79991234567",
        no_show_count: 2,
        manual_confirmation_required: true,
      }),
    ).toMatch(/no-show/);
  });

  it("allows scheduling when the owner has manually cleared the no-show block", () => {
    expect(
      validateLeadCanBeScheduled({
        phone: "+79991234567",
        no_show_count: 2,
        manual_confirmation_required: false,
      }),
    ).toBeNull();
  });
});

describe("viewing creation", () => {
  it("does not create a viewing when the lead is missing a phone number", async () => {
    const { sb, inserts, updates } = creationClient({
      id: "lead-1",
      property_id: "property-1",
      phone: null,
      no_show_count: 0,
      manual_confirmation_required: false,
    });

    const result = await createViewing(sb as never, {
      lead_id: "lead-1",
      scheduled_at: "2026-01-10T10:00:00.000Z",
      ends_at: "2026-01-10T10:30:00.000Z",
    });

    expect(result.data).toBeNull();
    expect(result.error?.message).toMatch(/телефона/);
    expect(inserts).toEqual([]);
    expect(updates).toEqual([]);
  });

  it("creates an awaiting-confirmation viewing and marks the lead scheduled", async () => {
    const { sb, inserts, updates } = creationClient({
      id: "lead-1",
      property_id: "property-1",
      phone: "+79991234567",
      no_show_count: 0,
      manual_confirmation_required: false,
    });

    const result = await createViewing(sb as never, {
      lead_id: "lead-1",
      scheduled_at: "2026-01-10T10:00:00.000Z",
      ends_at: "2026-01-10T10:30:00.000Z",
    });

    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({
      id: "viewing-1",
      lead_id: "lead-1",
      property_id: "property-1",
    });
    expect(inserts).toEqual([
      {
        table: "viewings",
        payload: {
          lead_id: "lead-1",
          property_id: "property-1",
          scheduled_at: "2026-01-10T10:00:00.000Z",
          ends_at: "2026-01-10T10:30:00.000Z",
          status: "awaiting_confirmation",
          confirmation_status: "pending",
        },
      },
    ]);
    expect(updates).toEqual([
      {
        table: "leads",
        filters: { id: "lead-1" },
        payload: { status: "viewing_scheduled" },
      },
    ]);
  });
});

describe("viewing completion state transitions", () => {
  it("pauses the lead after the first no-show without requiring manual confirmation", async () => {
    const { sb, updates } = completionClient(0);

    const result = await completeViewing(sb as never, "viewing-1", true);

    expect(result.no_show_count).toBe(1);
    expect(updates).toEqual([
      {
        table: "viewings",
        filters: { id: "viewing-1" },
        payload: {
          status: "no_show",
          no_show_flag: true,
          completed_at: null,
          confirmation_status: "missed",
        },
      },
      {
        table: "leads",
        filters: { id: "lead-1" },
        payload: {
          status: "paused",
          no_show_count: 1,
          manual_confirmation_required: false,
        },
      },
    ]);
  });

  it("requires owner confirmation after the second no-show", async () => {
    const { sb, updates } = completionClient(1);

    const result = await completeViewing(sb as never, "viewing-1", true);

    expect(result.no_show_count).toBe(2);
    expect(updates[1]).toEqual({
      table: "leads",
      filters: { id: "lead-1" },
      payload: {
        status: "paused",
        no_show_count: 2,
        manual_confirmation_required: true,
      },
    });
  });

  it("resets no-show state after a completed viewing", async () => {
    const { sb, updates } = completionClient(2);

    const result = await completeViewing(sb as never, "viewing-1", false);

    expect(result.no_show_count).toBe(0);
    expect(updates[0]).toEqual({
      table: "viewings",
      filters: { id: "viewing-1" },
      payload: {
        status: "completed",
        no_show_flag: false,
        completed_at: expect.any(String),
        confirmation_status: "completed",
      },
    });
    expect(updates[1]).toEqual({
      table: "leads",
      filters: { id: "lead-1" },
      payload: {
        status: "viewing_done",
        no_show_count: 0,
        manual_confirmation_required: false,
      },
    });
  });
});
