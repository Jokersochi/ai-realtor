const CORRELATION_ID_PATTERN = /^[A-Za-z0-9._:/-]+$/;
const MAX_CORRELATION_ID_LENGTH = 128;
const MAX_EXECUTION_ID_LENGTH = 160;

export type CorrelationContext = {
  correlationId: string;
  n8nExecutionId: string | null;
};

export function correlationContext(req: Request): CorrelationContext {
  return {
    correlationId: normalizeCorrelationId(req.headers.get("x-correlation-id")),
    n8nExecutionId: normalizeExecutionId(req.headers.get("x-n8n-execution-id")),
  };
}

export function normalizeCorrelationId(value: string | null | undefined): string {
  const candidate = value?.trim();
  if (
    candidate &&
    candidate.length <= MAX_CORRELATION_ID_LENGTH &&
    CORRELATION_ID_PATTERN.test(candidate)
  ) {
    return candidate;
  }
  return `app:${crypto.randomUUID()}`;
}

export function normalizeExecutionId(value: string | null | undefined): string | null {
  const candidate = value?.trim();
  if (!candidate) return null;
  if (candidate.length > MAX_EXECUTION_ID_LENGTH || !CORRELATION_ID_PATTERN.test(candidate)) {
    return null;
  }
  return candidate;
}

export function correlationHeaders(correlationId: string): HeadersInit {
  return { "X-Correlation-Id": correlationId };
}
