import { describe, expect, it } from "vitest";
import { correlationContext, normalizeCorrelationId, normalizeExecutionId } from "@/lib/correlation";

describe("automation correlation", () => {
  it("preserves a valid n8n correlation id", () => {
    const value = "n8n:daily-report:12345";
    expect(normalizeCorrelationId(value)).toBe(value);
  });

  it("replaces missing or unsafe correlation ids", () => {
    expect(normalizeCorrelationId(null)).toMatch(/^app:[0-9a-f-]{36}$/);
    expect(normalizeCorrelationId("bad value with spaces")).toMatch(/^app:[0-9a-f-]{36}$/);
    expect(normalizeCorrelationId("x".repeat(129))).toMatch(/^app:[0-9a-f-]{36}$/);
  });

  it("accepts only safe n8n execution ids", () => {
    expect(normalizeExecutionId("987654")).toBe("987654");
    expect(normalizeExecutionId("exec/abc-123")).toBe("exec/abc-123");
    expect(normalizeExecutionId("unsafe execution id")).toBeNull();
  });

  it("reads both automation headers from a request", () => {
    const req = new Request("https://example.test/api/viewings", {
      headers: {
        "x-correlation-id": "n8n:viewings:42",
        "x-n8n-execution-id": "42",
      },
    });

    expect(correlationContext(req)).toEqual({
      correlationId: "n8n:viewings:42",
      n8nExecutionId: "42",
    });
  });
});
