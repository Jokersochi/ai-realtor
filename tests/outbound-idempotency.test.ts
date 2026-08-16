import { beforeEach, describe, expect, it, vi } from "vitest";

const senderMocks = vi.hoisted(() => ({
  telegram: vi.fn(),
  whatsapp: vi.fn(),
}));

vi.mock("@/lib/adapters/senders", () => ({
  sendTelegramMessage: vi.fn(),
  sendWhatsAppMessage: vi.fn(),
  sendTelegramOwnerSummary: senderMocks.telegram,
  sendWhatsAppOwnerSummary: senderMocks.whatsapp,
}));

import { sendOwnerSummaryBoth } from "@/lib/services/outbound-service";

const summary = {
  lead_id: "11111111-1111-4111-8111-111111111111",
  property_id: "22222222-2222-4222-8222-222222222222",
  client_message: "synthetic test message",
  temperature: "hot" as const,
  status: "escalated" as const,
  ai_actions: ["test"],
  owner_next_action: "review",
  urgency: "high" as const,
};

function deliveryClient() {
  let sequence = 0;
  const rows = new Map<string, Record<string, any>>();

  const sb = {
    from(table: string) {
      if (table !== "outbound_messages") throw new Error(`unexpected table ${table}`);

      const state: {
        inserted?: Record<string, any>;
        insertError?: { code: string };
        patch?: Record<string, any>;
        filters: Record<string, unknown>;
      } = { filters: {} };

      const chain = {
        insert(payload: Record<string, any>) {
          const key = payload.idempotency_key as string | undefined;
          if (key && rows.has(key)) {
            state.insertError = { code: "23505" };
            return chain;
          }
          const row = { id: `row-${++sequence}`, ...payload };
          state.inserted = row;
          if (key) rows.set(key, row);
          return chain;
        },
        update(payload: Record<string, any>) {
          state.patch = payload;
          return chain;
        },
        select() {
          return chain;
        },
        eq(column: string, value: unknown) {
          state.filters[column] = value;
          return chain;
        },
        async single() {
          if (state.insertError) return { data: null, error: state.insertError };
          return { data: state.inserted ?? null, error: null };
        },
        async maybeSingle() {
          if (state.filters.idempotency_key) {
            return {
              data: rows.get(String(state.filters.idempotency_key)) ?? null,
              error: null,
            };
          }
          return { data: null, error: null };
        },
        then(resolve: (value: { error: null }) => void) {
          if (state.patch && state.filters.id) {
            for (const [key, row] of rows) {
              if (row.id === state.filters.id) rows.set(key, { ...row, ...state.patch });
            }
          }
          return Promise.resolve({ error: null }).then(resolve);
        },
      };

      return chain;
    },
  };

  return { sb, rows };
}

describe("owner-summary delivery idempotency", () => {
  beforeEach(() => {
    senderMocks.telegram.mockReset();
    senderMocks.whatsapp.mockReset();
    senderMocks.telegram.mockResolvedValue({
      ok: true,
      provider: "telegram",
      message_id: "tg-1",
    });
    senderMocks.whatsapp.mockResolvedValue({
      ok: false,
      provider: "whatsapp",
      code: "not_configured",
      message: "not configured",
    });
  });

  it("claims provider deliveries before sending and suppresses duplicate provider calls", async () => {
    const { sb, rows } = deliveryClient();

    const first = await sendOwnerSummaryBoth(sb as never, summary, {
      idempotencyPrefix: "daily-summary:property:2026-08-16:owner-summary",
    });
    const second = await sendOwnerSummaryBoth(sb as never, summary, {
      idempotencyPrefix: "daily-summary:property:2026-08-16:owner-summary",
    });

    expect(first.telegram).toMatchObject({ ok: true, message_id: "tg-1" });
    expect(first.whatsapp).toMatchObject({ ok: false, code: "not_configured" });
    expect(second.telegram).toMatchObject({ ok: true, message_id: "tg-1" });
    expect(second.whatsapp).toMatchObject({ ok: false, code: "not_configured" });

    expect(senderMocks.telegram).toHaveBeenCalledTimes(1);
    expect(senderMocks.whatsapp).toHaveBeenCalledTimes(1);
    expect(rows.size).toBe(2);
    expect(
      rows.get("daily-summary:property:2026-08-16:owner-summary:telegram"),
    ).toMatchObject({ status: "sent", provider_message_id: "tg-1" });
    expect(
      rows.get("daily-summary:property:2026-08-16:owner-summary:whatsapp"),
    ).toMatchObject({ status: "not_configured" });
  });
});
