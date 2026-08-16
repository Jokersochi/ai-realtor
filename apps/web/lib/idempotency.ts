import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:/-]+$/;
const MAX_IDEMPOTENCY_KEY_LENGTH = 512;
const PROCESSING_STALE_MS = 60_000;

export type IdempotencyAcquireResult =
  | { state: "acquired"; key: string; requestHash: string }
  | { state: "cached"; key: string; requestHash: string; response: unknown; status: number }
  | { state: "conflict"; key: string; requestHash: string }
  | { state: "processing"; key: string; requestHash: string };

export function readIdempotencyKey(req: Request):
  | { ok: true; key: string }
  | { ok: false; code: "idempotency_key_required" | "idempotency_key_invalid" } {
  const value = req.headers.get("idempotency-key")?.trim();
  if (!value) return { ok: false, code: "idempotency_key_required" };
  if (value.length > MAX_IDEMPOTENCY_KEY_LENGTH || !IDEMPOTENCY_KEY_PATTERN.test(value)) {
    return { ok: false, code: "idempotency_key_invalid" };
  }
  return { ok: true, key: value };
}

export function hashIdempotencyRequest(operation: string, payload: unknown): string {
  return createHash("sha256")
    .update(stableJson({ operation, payload }))
    .digest("hex");
}

export function viewingCreateIdempotencyKey(leadId: string, scheduledAt: string) {
  return `viewing:${leadId}:${scheduledAt}`;
}

export function viewingCancelIdempotencyKey(viewingId: string) {
  return `viewing:${viewingId}:cancel`;
}

export function viewingCompleteIdempotencyKey(viewingId: string, noShow: boolean) {
  return `viewing:${viewingId}:complete:${noShow}`;
}

export async function acquireIdempotency(
  sb: SupabaseClient,
  input: { key: string; operation: string; requestHash: string; ownerId?: string | null },
): Promise<IdempotencyAcquireResult> {
  const existing = await loadKey(sb, input.key);
  if (existing.error) throw existing.error;
  if (existing.data) return resolveExisting(sb, input, existing.data);

  const inserted = await sb
    .from("automation_idempotency_keys")
    .insert({
      key: input.key,
      owner_id: input.ownerId ?? null,
      operation: input.operation,
      request_hash: input.requestHash,
      status: "processing",
    })
    .select("key, request_hash, status, response_json, response_status, updated_at")
    .single();

  if (!inserted.error) {
    return { state: "acquired", key: input.key, requestHash: input.requestHash };
  }

  if ((inserted.error as { code?: string }).code !== "23505") throw inserted.error;

  const raced = await loadKey(sb, input.key);
  if (raced.error || !raced.data) throw raced.error ?? new Error("idempotency_key_race_lost");
  return resolveExisting(sb, input, raced.data);
}

export async function completeIdempotency(
  sb: SupabaseClient,
  input: { key: string; requestHash: string; response: unknown; status: number },
) {
  return sb
    .from("automation_idempotency_keys")
    .update({
      status: "completed",
      response_json: input.response,
      response_status: input.status,
      error_code: null,
    })
    .eq("key", input.key)
    .eq("request_hash", input.requestHash)
    .eq("status", "processing");
}

export async function failIdempotency(
  sb: SupabaseClient,
  input: { key: string; requestHash: string; errorCode: string },
) {
  return sb
    .from("automation_idempotency_keys")
    .update({ status: "failed", error_code: input.errorCode })
    .eq("key", input.key)
    .eq("request_hash", input.requestHash)
    .eq("status", "processing");
}

async function loadKey(sb: SupabaseClient, key: string) {
  return sb
    .from("automation_idempotency_keys")
    .select("key, request_hash, status, response_json, response_status, updated_at")
    .eq("key", key)
    .maybeSingle();
}

async function resolveExisting(
  sb: SupabaseClient,
  input: { key: string; operation: string; requestHash: string; ownerId?: string | null },
  row: {
    key: string;
    request_hash: string;
    status: "processing" | "completed" | "failed";
    response_json: unknown;
    response_status: number | null;
    updated_at: string;
  },
): Promise<IdempotencyAcquireResult> {
  if (row.request_hash !== input.requestHash) {
    return { state: "conflict", key: input.key, requestHash: input.requestHash };
  }

  if (row.status === "completed") {
    return {
      state: "cached",
      key: input.key,
      requestHash: input.requestHash,
      response: row.response_json,
      status: row.response_status ?? 200,
    };
  }

  const isStale = Date.now() - Date.parse(row.updated_at) >= PROCESSING_STALE_MS;
  if (row.status === "failed" || isStale) {
    const reclaimed = await sb
      .from("automation_idempotency_keys")
      .update({
        status: "processing",
        operation: input.operation,
        owner_id: input.ownerId ?? null,
        error_code: null,
      })
      .eq("key", input.key)
      .eq("request_hash", input.requestHash)
      .eq("status", row.status)
      .eq("updated_at", row.updated_at)
      .select("key")
      .maybeSingle();

    if (!reclaimed.error && reclaimed.data) {
      return { state: "acquired", key: input.key, requestHash: input.requestHash };
    }
    if (reclaimed.error) throw reclaimed.error;
  }

  return { state: "processing", key: input.key, requestHash: input.requestHash };
}

function stableJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null) return "null";
  if (typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;

  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
    .join(",")}}`;
}
