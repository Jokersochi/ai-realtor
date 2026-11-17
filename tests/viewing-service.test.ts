import { describe, expect, it } from "vitest";
import { validateLeadCanBeScheduled } from "@/lib/schedule";
import { completeViewing, createViewing } from "@/lib/services/viewing-service";

const validLead = {
  id: "lead-1",
  property_id: "property-1",
  phone: "+79991234567",
  no_show_count: 0,
  manual_confirmation_required: false,
};

function creationClient({
  lead = validLead,
  leadError = null,
  insertError = null,
}: {
  lead?: typeof validLead | null;
  leadError?: Error | null;
  insertError?: Error | null;
} = {}) {
  const inserts: Array<{ table: string; payload: Record<string, unknown> }> = [];
  const updates: Array<{ table: string; payload: Record<string, unknown>; filters: Record<string, string> }> = [];

  const sb = {
    from(table: string) {
      const filters: Record<string, string> = {};
      let insertedPayload: Record<string, unknown> | null = null;
      return {
        select() { return this; },
        eq(column: string, value: string) { filters[column] = value; return this; },
        async maybeSingle() { return { data: lead, error: leadError }; },
        insert(payload: Record<string, unknown>) { insertedPayload = payload; inserts.push({ table, payload }); return this; },
        update(payload: Record<string, unknown>) { updates.push({ table, payload, filters }); return this; },
        async single() {
          if (insertError) return { data: null, error: insertError };
          return { data: { id: "viewing-1", ...insertedPayload }, error: null };
        },
      };
    },
  };
  return { sb, inserts, updates };
}

function completionClient(
  currentNoShowCount: number,
  options: { status?: string; updateError?: Error | null } = {},
) {
  const updates: Array<{ table: string; payload: Record<string, unknown>; filters: Record<string, string> }> = [];
  let viewingStatus = options.status ?? "confirmed";

  const sb = {
    from(table: string) {
      const filters: Record<string, string> = {};
      let updatePayload: Record<string, unknown> | null = null;
      return {
        update(payload: Record<string, unknown>) { updatePayload = payload; updates.push({ table, payload, filters }); return this; },
        select() { return this; },
        eq(column: string, value: string) { filters[column] = value; return this; },
        async maybeSingle() {
          if (table !== "viewings") return { data: null, error: null };
          if (updatePayload) {
            if (options.updateError) return { data: null, error: options.updateError };
            if (filters.status && filters.status !== viewingStatus) return { data: null, error: null };
            viewingStatus = String(updatePayload.status ?? viewingStatus);
          }
          return { data: { id: "viewing-1", lead_id: "lead-1", status: viewingStatus }, error: null };
        },
        async single() { return { data: { no_show_count: currentNoShowCount }, error: null }; },
      };
    },
  };
  return { sb, updates, getViewingStatus: () => viewingStatus };
}

describe("viewing creation state transitions", () => {
  const viewingInput = {
    lead_id: "lead-1",
    scheduled_at: "2026-06-10T10:00:00.000Z",
    ends_at: "2026-06-10T11:00:00.000Z",
  };

  it("creates an awaiting-confirmation viewing from the lead property and marks the lead scheduled", async () => {
    const { sb, inserts, updates } = creationClient();
    const result = await createViewing(sb as never, viewingInput);
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ id: "viewing-1", lead_id: "lead-1", property_id: "property-1", scheduled_at: viewingInput.scheduled_at, ends_at: viewingInput.ends_at, status: "awaiting_confirmation", confirmation_status: "pending" });
    expect(inserts).toHaveLength(1);
    expect(updates).toEqual([{ table: "leads", filters: { id: "lead-1" }, payload: { status: "viewing_scheduled" } }]);
  });

  it("does not insert a viewing when the lead cannot be found", async () => {
    const { sb, inserts, updates } = creationClient({ lead: null });
    const result = await createViewing(sb as never, viewingInput);
    expect(result.data).toBeNull();
    expect(result.error).toEqual(new Error("lead_not_found"));
    expect(inserts).toEqual([]);
    expect(updates).toEqual([]);
  });

  it("does not mark the lead scheduled when the viewing insert fails", async () => {
    const insertError = new Error("insert_failed");
    const { sb, inserts, updates } = creationClient({ insertError });
    const result = await createViewing(sb as never, viewingInput);
    expect(result).toEqual({ data: null, error: insertError });
    expect(inserts).toHaveLength(1);
    expect(updates).toEqual([]);
  });
});

describe("viewing scheduling business gates", () => {
  it("blocks viewing creation until the lead has a phone", () => {
    expect(validateLeadCanBeScheduled({ phone: null, no_show_count: 0, manual_confirmation_required: false })).toMatch(/телефона/);
  });
  it("blocks scheduling after two no-shows when owner confirmation is required", () => {
    expect(validateLeadCanBeScheduled({ phone: "+79991234567", no_show_count: 2, manual_confirmation_required: true })).toMatch(/no-show/);
  });
  it("allows scheduling when the owner has manually cleared the no-show block", () => {
    expect(validateLeadCanBeScheduled({ phone: "+79991234567", no_show_count: 2, manual_confirmation_required: false })).toBeNull();
  });
});

describe("viewing completion state transitions", () => {
  it("pauses the lead after the first no-show without requiring manual confirmation", async () => {
    const { sb, updates } = completionClient(0);
    const result = await completeViewing(sb as never, "viewing-1", true);
    expect(result.no_show_count).toBe(1);
    expect(updates).toHaveLength(2);
    expect(updates[0]).toMatchObject({ table: "viewings", filters: { id: "viewing-1", status: "confirmed" }, payload: { status: "no_show", no_show_flag: true, completed_at: null, confirmation_status: "missed" } });
    expect(updates[1]).toEqual({ table: "leads", filters: { id: "lead-1" }, payload: { status: "paused", no_show_count: 1, manual_confirmation_required: false } });
  });

  it("requires owner confirmation after the second no-show", async () => {
    const { sb, updates } = completionClient(1);
    const result = await completeViewing(sb as never, "viewing-1", true);
    expect(result.no_show_count).toBe(2);
    expect(updates[1]).toEqual({ table: "leads", filters: { id: "lead-1" }, payload: { status: "paused", no_show_count: 2, manual_confirmation_required: true } });
  });

  it("resets no-show state after a completed viewing", async () => {
    const { sb, updates } = completionClient(2);
    const result = await completeViewing(sb as never, "viewing-1", false);
    expect(result.no_show_count).toBe(0);
    expect(updates[0]).toMatchObject({ table: "viewings", filters: { id: "viewing-1", status: "confirmed" }, payload: { status: "completed", no_show_flag: false, completed_at: expect.any(String), confirmation_status: "completed" } });
    expect(updates[1]).toEqual({ table: "leads", filters: { id: "lead-1" }, payload: { status: "viewing_done", no_show_count: 0, manual_confirmation_required: false } });
  });

  it("treats a repeated no-show completion as a no-op", async () => {
    const { sb, updates } = completionClient(1, { status: "no_show" });
    const result = await completeViewing(sb as never, "viewing-1", true);
    expect(result.error).toBeNull();
    expect(result.no_show_count).toBe(1);
    expect(updates).toEqual([]);
  });

  it("treats a repeated successful completion as a no-op", async () => {
    const { sb, updates } = completionClient(0, { status: "completed" });
    const result = await completeViewing(sb as never, "viewing-1", false);
    expect(result.error).toBeNull();
    expect(result.no_show_count).toBe(0);
    expect(updates).toEqual([]);
  });

  it("rejects changing one terminal completion state into another", async () => {
    const { sb, updates } = completionClient(1, { status: "no_show" });
    const result = await completeViewing(sb as never, "viewing-1", false);
    expect(result.error).toEqual(new Error("viewing_terminal_state_conflict"));
    expect(updates).toEqual([]);
  });

  it("does not mutate the lead when the viewing update fails", async () => {
    const updateError = new Error("viewing update failed");
    const { sb, updates } = completionClient(0, { updateError });
    const result = await completeViewing(sb as never, "viewing-1", false);
    expect(result).toMatchObject({ data: null, error: updateError, no_show_count: null });
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ table: "viewings", filters: { id: "viewing-1", status: "confirmed" } });
  });
});
