import { createHash } from "node:crypto";
import type { N8nFailurePayload } from "@ai-realtor/shared";

const STATIC_TARGETS = new Set([
  "/api/ai/reply",
  "/api/dashboard",
  "/api/leads",
  "/api/leads/inbound",
  "/api/owner/daily-summary",
  "/api/viewings",
]);
const VIEWING_ACTION_TARGET = /^\/api\/viewings\/[0-9a-fA-F-]{36}\/(?:cancel|complete)$/;

export function isAllowedN8nTarget(targetPath: string): boolean {
  return STATIC_TARGETS.has(targetPath) || VIEWING_ACTION_TARGET.test(targetPath);
}

export function replayPayloadSha256(payload: unknown): string {
  return createHash("sha256").update(stableJson(payload)).digest("hex");
}

export function failureDedupeKey(input: N8nFailurePayload): string {
  return createHash("sha256")
    .update(
      stableJson({
        environment: input.environment,
        workflow_id: input.workflow_id,
        execution_id: input.execution_id,
        failed_node: input.failed_node,
        operation: input.operation,
        target_path: input.target_path,
        correlation_id: input.correlation_id,
        idempotency_key: input.idempotency_key ?? null,
      }),
    )
    .digest("hex");
}

export function safeFailureSummary(input: N8nFailurePayload): string {
  const status = input.http_status ? `http_${input.http_status}` : "no_http_status";
  return `${input.failure_class}:${status}${input.error_code ? `:${input.error_code}` : ""}`.slice(0, 500);
}

export function formatN8nFailureAlert(input: {
  environment: string;
  workflowName: string;
  failedNode: string;
  failureClass: string;
  httpStatus: number | null;
  attemptCount: number;
  occurredAt: string;
  correlationId: string;
  executionId: string;
  deadLetterId: string;
}): string {
  return [
    "AI Realtor automation failure",
    `Environment: ${input.environment}`,
    `Workflow: ${input.workflowName}`,
    `Node: ${input.failedNode}`,
    `Failure: ${input.failureClass}${input.httpStatus ? ` / HTTP ${input.httpStatus}` : ""}`,
    `Attempts: ${input.attemptCount}`,
    `UTC: ${input.occurredAt}`,
    `Correlation: ${input.correlationId}`,
    `Execution: ${input.executionId}`,
    `DLQ: ${input.deadLetterId}`,
  ].join("\n");
}

function stableJson(value: unknown): string {
  if (value === undefined || value === null) return "null";
  if (typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
    .join(",")}}`;
}
