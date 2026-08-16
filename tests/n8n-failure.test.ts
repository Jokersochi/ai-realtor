import { describe, expect, it } from "vitest";
import type { N8nFailurePayload } from "@ai-realtor/shared";
import {
  failureDedupeKey,
  formatN8nFailureAlert,
  isAllowedN8nTarget,
  safeFailureSummary,
} from "@/lib/n8n-failure";

const failure: N8nFailurePayload = {
  environment: "staging",
  workflow_id: "wf-1",
  workflow_name: "AI Realtor reminders",
  execution_id: "exec-1",
  failed_node: "POST /api/ai/reply reminder",
  operation: "reminder_2h",
  target_path: "/api/ai/reply",
  correlation_id: "n8n:wf-1:exec-1",
  idempotency_key: "reply:viewing-1:reminder_2h:2026-08-16",
  failure_class: "server",
  http_status: 503,
  error_code: "upstream_unavailable",
  error_message_redacted: "Sensitive Name +79991234567 should never be trusted as plaintext",
  attempt_count: 3,
  replay_payload: { body: { phone: "+79991234567", message: "private" } },
};

describe("n8n terminal failure metadata", () => {
  it("allows only canonical replay targets", () => {
    expect(isAllowedN8nTarget("/api/ai/reply")).toBe(true);
    expect(isAllowedN8nTarget("/api/viewings/123e4567-e89b-12d3-a456-426614174000/complete")).toBe(true);
    expect(isAllowedN8nTarget("https://example.com/api/ai/reply")).toBe(false);
    expect(isAllowedN8nTarget("/api/unknown")).toBe(false);
  });

  it("builds a stable dedupe key without replay payload contents", () => {
    const first = failureDedupeKey(failure);
    const second = failureDedupeKey({ ...failure, replay_payload: { body: { different: true } } });
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).toBe(second);
  });

  it("does not trust arbitrary incoming error text for plaintext DLQ metadata", () => {
    const summary = safeFailureSummary(failure);
    expect(summary).toBe("server:http_503:upstream_unavailable");
    expect(summary).not.toContain("Sensitive Name");
    expect(summary).not.toContain("+79991234567");
  });

  it("formats Telegram alerts from allowlisted technical fields only", () => {
    const alert = formatN8nFailureAlert({
      environment: failure.environment,
      workflowName: failure.workflow_name,
      failedNode: failure.failed_node,
      failureClass: failure.failure_class,
      httpStatus: failure.http_status ?? null,
      attemptCount: failure.attempt_count,
      occurredAt: "2026-08-16T06:30:00.000Z",
      correlationId: failure.correlation_id,
      executionId: failure.execution_id,
      deadLetterId: "123e4567-e89b-12d3-a456-426614174001",
    });

    expect(alert).toContain("Correlation: n8n:wf-1:exec-1");
    expect(alert).toContain("DLQ: 123e4567-e89b-12d3-a456-426614174001");
    expect(alert).not.toContain("Sensitive Name");
    expect(alert).not.toContain("+79991234567");
    expect(alert).not.toContain("private");
  });
});
