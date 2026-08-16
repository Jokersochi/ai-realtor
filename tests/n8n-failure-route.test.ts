import { Buffer } from "node:buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  telegram: vi.fn(),
}));

vi.mock("@/lib/supabase-server", () => ({
  serviceClient: () => mocks.client,
}));

vi.mock("@/lib/adapters/senders", () => ({
  sendTelegramMessage: mocks.telegram,
}));

import { POST } from "@/app/api/ops/n8n-failures/route";

const correlationId = "n8n:wf-1:exec-1";
const executionId = "exec-1";
const deadLetterId = "11111111-1111-4111-8111-111111111111";

const validFailure = {
  owner_id: null,
  environment: "staging",
  workflow_id: "wf-1",
  workflow_name: "AI Realtor v1 - reminders",
  execution_id: executionId,
  failed_node: "reminder_reply_request",
  operation: "reminder_2h",
  target_path: "/api/ai/reply",
  correlation_id: correlationId,
  idempotency_key: "reply:viewing-1:reminder_2h:2026-08-16",
  failure_class: "server",
  http_status: 503,
  error_code: "upstream_unavailable",
  error_message_redacted: "Sensitive Name +79991234567 private message",
  attempt_count: 3,
  replay_payload: {
    method: "POST",
    target_path: "/api/ai/reply",
    body: {
      name: "Sensitive Name",
      phone: "+79991234567",
      message: "private message",
    },
    idempotency_key: "reply:viewing-1:reminder_2h:2026-08-16",
  },
};

function request(body: unknown, options: { secret?: string; correlation?: string; execution?: string } = {}) {
  return new NextRequest("http://localhost/api/ops/n8n-failures", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(options.secret ? { "x-ai-realtor-secret": options.secret } : {}),
      ...(options.correlation ? { "x-correlation-id": options.correlation } : {}),
      ...(options.execution ? { "x-n8n-execution-id": options.execution } : {}),
    },
    body: JSON.stringify(body),
  });
}

function deadLetterClient(options: {
  duplicate?: boolean;
  insertError?: { code?: string; message?: string } | null;
  existingId?: string | null;
  updateError?: { message?: string } | null;
} = {}) {
  const inserts: Record<string, unknown>[] = [];
  const updates: Record<string, unknown>[] = [];
  const filters: Record<string, unknown>[] = [];

  const client = {
    from(table: string) {
      let mode: "insert" | "select" | "update" | null = null;
      const localFilters: Record<string, unknown> = {};
      const chain = {
        insert(payload: Record<string, unknown>) {
          mode = "insert";
          inserts.push(payload);
          return this;
        },
        update(payload: Record<string, unknown>) {
          mode = "update";
          updates.push(payload);
          return this;
        },
        select() {
          if (!mode) mode = "select";
          return this;
        },
        eq(column: string, value: unknown) {
          localFilters[column] = value;
          filters.push({ table, ...localFilters });
          if (mode === "update") {
            return Promise.resolve({ error: options.updateError ?? null });
          }
          return this;
        },
        async single() {
          if (mode !== "insert") return { data: null, error: null };
          if (options.insertError) return { data: null, error: options.insertError };
          if (options.duplicate) return { data: null, error: { code: "23505", message: "duplicate" } };
          return { data: { id: deadLetterId }, error: null };
        },
        async maybeSingle() {
          return options.existingId === null
            ? { data: null, error: null }
            : { data: { id: options.existingId ?? deadLetterId }, error: null };
        },
      };
      return chain;
    },
  };

  return { client, inserts, updates, filters };
}

describe("POST /api/ops/n8n-failures", () => {
  beforeEach(() => {
    process.env.N8N_WEBHOOK_SECRET = "test-automation-secret";
    process.env.SUPABASE_OWNER_USER_ID = "22222222-2222-4222-8222-222222222222";
    process.env.DLQ_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    mocks.telegram.mockReset();
    mocks.telegram.mockResolvedValue({ ok: true, provider: "telegram", message_id: "42" });
    mocks.client = deadLetterClient().client;
  });

  it("rejects invalid automation authentication before touching the DLQ", async () => {
    const { client, inserts } = deadLetterClient();
    mocks.client = client;

    const response = await POST(
      request(validFailure, { correlation: correlationId, execution: executionId }),
    );

    expect(response.status).toBe(403);
    expect(inserts).toEqual([]);
    expect(mocks.telegram).not.toHaveBeenCalled();
  });

  it("returns validation 400 for an invalid failure contract", async () => {
    const response = await POST(
      request(
        { ...validFailure, attempt_count: 4 },
        { secret: "test-automation-secret", correlation: correlationId, execution: executionId },
      ),
    );

    expect(response.status).toBe(400);
    expect(mocks.telegram).not.toHaveBeenCalled();
  });

  it("persists encrypted DLQ data before sending one redacted Telegram alert", async () => {
    const { client, inserts } = deadLetterClient();
    mocks.client = client;

    const response = await POST(
      request(validFailure, {
        secret: "test-automation-secret",
        correlation: correlationId,
        execution: executionId,
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(response.headers.get("x-correlation-id")).toBe(correlationId);
    expect(body.data).toMatchObject({
      dead_letter_id: deadLetterId,
      deduplicated: false,
      alert_status: "sent",
    });
    expect(inserts).toHaveLength(1);
    const persisted = JSON.stringify(inserts[0]);
    expect(persisted).not.toContain("Sensitive Name");
    expect(persisted).not.toContain("+79991234567");
    expect(persisted).not.toContain("private message");
    expect(persisted).toContain("aes-256-gcm");

    expect(mocks.telegram).toHaveBeenCalledTimes(1);
    const alert = JSON.stringify(mocks.telegram.mock.calls[0]?.[0]);
    expect(alert).toContain(correlationId);
    expect(alert).toContain(deadLetterId);
    expect(alert).not.toContain("Sensitive Name");
    expect(alert).not.toContain("+79991234567");
    expect(alert).not.toContain("private message");
  });

  it("deduplicates a repeated terminal callback without a second Telegram alert", async () => {
    const { client, updates } = deadLetterClient({ duplicate: true, existingId: deadLetterId });
    mocks.client = client;

    const response = await POST(
      request(validFailure, {
        secret: "test-automation-secret",
        correlation: correlationId,
        execution: executionId,
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(body.data).toMatchObject({
      dead_letter_id: deadLetterId,
      deduplicated: true,
      alert_status: "deduplicated",
    });
    expect(updates).toHaveLength(1);
    expect(mocks.telegram).not.toHaveBeenCalled();
  });

  it("keeps the durable DLQ row and returns 202 when Telegram delivery fails", async () => {
    const { client, inserts } = deadLetterClient();
    mocks.client = client;
    mocks.telegram.mockResolvedValue({
      ok: false,
      provider: "telegram",
      code: "send_failed",
      message: "synthetic failure",
    });

    const response = await POST(
      request(validFailure, {
        secret: "test-automation-secret",
        correlation: correlationId,
        execution: executionId,
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(body.data.alert_status).toBe("failed");
    expect(inserts).toHaveLength(1);
    expect(mocks.telegram).toHaveBeenCalledTimes(1);
  });

  it("rejects payload/header correlation mismatches", async () => {
    const response = await POST(
      request(validFailure, {
        secret: "test-automation-secret",
        correlation: "n8n:wf-1:other-exec",
        execution: executionId,
      }),
    );

    expect(response.status).toBe(409);
    expect(mocks.telegram).not.toHaveBeenCalled();
  });
});
