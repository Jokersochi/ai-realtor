import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { correlationContext, correlationHeaders } from "./correlation";

export function requestId(): string {
  return crypto.randomUUID();
}

export function jsonOk<T>(data: T, status = 200, correlationId?: string) {
  return NextResponse.json(
    { data, request_id: requestId() },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(correlationId ? correlationHeaders(correlationId) : {}),
      },
    },
  );
}

export function jsonError(error: string, status = 400, details?: unknown, message = error, correlationId?: string) {
  return NextResponse.json(
    { error, message, details, request_id: requestId() },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...(correlationId ? correlationHeaders(correlationId) : {}),
      },
    },
  );
}

export function validationError(error: ZodError, correlationId?: string) {
  return jsonError("validation_error", 400, error.flatten(), "Request validation failed.", correlationId);
}

export function requireAutomationSecret(req: NextRequest) {
  const { correlationId } = correlationContext(req);
  const expected = process.env.N8N_WEBHOOK_SECRET;
  const allowLocalBypass = process.env.ALLOW_UNAUTH_WEBHOOKS === "true" && process.env.NODE_ENV !== "production";
  if (!expected && allowLocalBypass) return null;
  if (!expected) {
    return jsonError(
      "automation_secret_not_configured",
      503,
      undefined,
      "N8N_WEBHOOK_SECRET is required.",
      correlationId,
    );
  }

  const actual = req.headers.get("x-ai-realtor-secret");
  if (actual !== expected) {
    return jsonError("forbidden", 403, undefined, "Invalid automation webhook secret.", correlationId);
  }
  return null;
}

export function requireSameOrigin(req: Request) {
  const method = req.method.toUpperCase();
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return null;

  const expectedOrigin = process.env.APP_ORIGIN || new URL(req.url).origin;
  const origin = req.headers.get("origin");
  if (origin) {
    return origin === expectedOrigin
      ? null
      : jsonError("forbidden_origin", 403, undefined, "Request origin is not allowed.");
  }

  const referer = req.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin === expectedOrigin
        ? null
        : jsonError("forbidden_origin", 403, undefined, "Request referer is not allowed.");
    } catch {
      return jsonError("forbidden_origin", 403, undefined, "Request referer is invalid.");
    }
  }

  return jsonError("missing_origin", 403, undefined, "State-changing owner requests require an Origin or Referer header.");
}

export function getClientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
