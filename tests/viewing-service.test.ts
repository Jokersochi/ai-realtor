import { afterEach, describe, expect, it, vi } from "vitest";
import { validateLeadCanBeScheduled } from "@/lib/schedule";
import { completeViewing } from "@/lib/services/viewing-service";

const viewingId = "22222222-2222-4222-8222-222222222222";
const leadId = "11111111-1111-4111-8111-111111111111";
const completedAt = "2026-05-24T10:00:00.000Z";

type QueryResult = {
  data: Record<string, unknown> | null;
  error: Error | null;
};

function completionClient({
  leadNoShowCount = 0,
  viewingResult = { data: { id: viewingId, lead_id: leadId }, error: null },
}: {
  leadNoShowCount?: number;
  viewingResult?: QueryResult;
} = {}) {
  const viewingUpdates: Array<Record<string, unknown>> = [];
  const leadUpdates: Array<{ payload: Record<string, unknown>; id: string }> = [];

  const sb = {
    from(table: string) {
      if (table === "viewings") {
        return {
          update(payload: Record<string, unknown>) {
            viewingUpdates.push(payload);
            const chain = {
              eq: () => chain,
              select: () => chain,
              single: async () => viewingResult,
            };
            return chain;
          },
        };
      }

      if (table === "leads") {
        return {
          select: () => {
            const chain = {
              eq: () => chain,
              single: async () => ({ data: { no_show_count: leadNoShowCount }, error: null }),
            };
            return chain;
          },
          update(payload: Record<string, unknown>) {
            return {
              eq: (_column: string, id: string) => {
                leadUpdates.push({ payload, id });
                return { data: null, error: null };
              },
            };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { sb, viewingUpdates, leadUpdates };
}

afterEach(() => {
  vi.useRealTimers();
});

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

describe("viewing completion state transitions", () => {
  it("marks successful viewing completion and clears no-show lock state", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(completedAt));
    const client = completionClient({ leadNoShowCount: 1 });

    const result = await completeViewing(client.sb as never, viewingId, false);

    expect(result.no_show_count).toBe(0);
    expect(client.viewingUpdates).toEqual([
      {
        status: "completed",
        no_show_flag: false,
        completed_at: completedAt,
        confirmation_status: "completed",
      },
    ]);
    expect(client.leadUpdates).toEqual([
      {
        id: leadId,
        payload: {
          status: "viewing_done",
          no_show_count: 0,
          manual_confirmation_required: false,
        },
      },
    ]);
  });

  it("pauses a lead after the first no-show without requiring manual confirmation", async () => {
    const client = completionClient({ leadNoShowCount: 0 });

    const result = await completeViewing(client.sb as never, viewingId, true);

    expect(result.no_show_count).toBe(1);
    expect(client.viewingUpdates).toEqual([
      {
        status: "no_show",
        no_show_flag: true,
        completed_at: null,
        confirmation_status: "missed",
      },
    ]);
    expect(client.leadUpdates).toEqual([
      {
        id: leadId,
        payload: {
          status: "paused",
          no_show_count: 1,
          manual_confirmation_required: false,
        },
      },
    ]);
  });

  it("requires manual confirmation after the second no-show", async () => {
    const client = completionClient({ leadNoShowCount: 1 });

    const result = await completeViewing(client.sb as never, viewingId, true);

    expect(result.no_show_count).toBe(2);
    expect(client.leadUpdates).toEqual([
      {
        id: leadId,
        payload: {
          status: "paused",
          no_show_count: 2,
          manual_confirmation_required: true,
        },
      },
    ]);
  });

  it("skips lead updates when the viewing update fails", async () => {
    const updateError = new Error("viewing update failed");
    const client = completionClient({ viewingResult: { data: null, error: updateError } });

    const result = await completeViewing(client.sb as never, viewingId, false);

    expect(result).toMatchObject({ data: null, error: updateError, no_show_count: null });
    expect(client.leadUpdates).toEqual([]);
  });
});
