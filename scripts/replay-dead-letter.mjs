#!/usr/bin/env node

import { createDecipheriv } from "node:crypto";

const args = new Set(process.argv.slice(2));
const idArg = process.argv.find((value) => value.startsWith("--id="));
const deadLetterId = idArg?.slice("--id=".length) ?? null;
const execute = args.has("--execute");
const dryRun = !execute || args.has("--dry-run");

if (!deadLetterId || !/^[0-9a-fA-F-]{36}$/.test(deadLetterId)) {
  fail("Usage: node scripts/replay-dead-letter.mjs --id=<DLQ_UUID> [--dry-run|--execute]");
}
if (args.has("--execute") && args.has("--dry-run")) {
  fail("Choose exactly one mode: --dry-run or --execute.");
}

const supabaseUrl = requiredEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/$/, "");
const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
const appUrl = requiredEnv("AI_REALTOR_APP_URL").replace(/\/$/, "");
const automationSecret = requiredEnv("N8N_WEBHOOK_SECRET");
const encryptionKey = parseKey(requiredEnv("DLQ_ENCRYPTION_KEY"));

const row = await fetchDeadLetter(deadLetterId);
if (!row) fail(`Dead letter ${deadLetterId} was not found.`);
if (["resolved", "discarded"].includes(row.status)) {
  fail(`Dead letter ${deadLetterId} is ${row.status}; replay is blocked.`);
}
if (row.status === "replaying") {
  fail(`Dead letter ${deadLetterId} is already replaying; concurrent replay is blocked.`);
}
if (row.status !== "pending") {
  fail(`Dead letter ${deadLetterId} has unsupported status ${row.status}.`);
}

const replay = decryptReplayPayload(row.replay_payload_encrypted, encryptionKey);
const request = validateReplayPayload(replay, row);

printMetadata({
  mode: dryRun ? "dry-run" : "execute",
  dead_letter_id: row.id,
  status: row.status,
  operation: row.operation,
  correlation_id: row.correlation_id,
  execution_id: row.execution_id,
  target_path: request.targetPath,
  method: request.method,
  has_idempotency_key: Boolean(request.idempotencyKey),
  replay_count: row.replay_count ?? 0,
});

if (dryRun) {
  console.log("Dry run only. No database state or business side effect was changed.");
  process.exit(0);
}

const replayStartedAt = new Date().toISOString();
const claimed = await updateDeadLetter(
  row.id,
  { status: "replaying", replay_count: (row.replay_count ?? 0) + 1, last_replay_at: replayStartedAt, resolved_at: null },
  "pending",
);
if (!claimed) fail("Replay claim failed because the DLQ row changed concurrently.");

await auditReplay(row, "dead_letter.replaying", {
  replay_count: (row.replay_count ?? 0) + 1,
  target_path: request.targetPath,
  method: request.method,
});

let response;
try {
  response = await replayRequest(request, row);
} catch (error) {
  await updateDeadLetter(row.id, { status: "pending" }, "replaying");
  await auditReplay(row, "dead_letter.replay_failed", { failure_class: "network_or_timeout" });
  fail(`Replay request failed before an HTTP response: ${safeError(error)}`);
}

if (response.ok) {
  const resolvedAt = new Date().toISOString();
  const resolved = await updateDeadLetter(row.id, { status: "resolved", resolved_at: resolvedAt }, "replaying");
  if (!resolved) fail("Business request succeeded, but the DLQ row could not be marked resolved. Inspect manually before retrying.");
  await auditReplay(row, "dead_letter.resolved", { http_status: response.status });
  console.log(`Replay succeeded with HTTP ${response.status}; dead letter is resolved.`);
  process.exit(0);
}

await updateDeadLetter(row.id, { status: "pending" }, "replaying");
await auditReplay(row, "dead_letter.replay_failed", { http_status: response.status });
fail(`Replay returned HTTP ${response.status}; dead letter returned to pending. Response body was not printed.`);

async function fetchDeadLetter(id) {
  const url = new URL(`${supabaseUrl}/rest/v1/automation_dead_letters`);
  url.searchParams.set("id", `eq.${id}`);
  url.searchParams.set(
    "select",
    "id,status,replay_count,correlation_id,execution_id,idempotency_key,replay_payload_encrypted,operation",
  );
  const response = await fetch(url, { headers: supabaseHeaders() });
  if (!response.ok) fail(`Supabase DLQ lookup failed with HTTP ${response.status}.`);
  const rows = await response.json();
  return rows[0] ?? null;
}

async function updateDeadLetter(id, patch, expectedStatus) {
  const url = new URL(`${supabaseUrl}/rest/v1/automation_dead_letters`);
  url.searchParams.set("id", `eq.${id}`);
  url.searchParams.set("status", `eq.${expectedStatus}`);
  const response = await fetch(url, {
    method: "PATCH",
    headers: { ...supabaseHeaders(), "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  if (!response.ok) fail(`Supabase DLQ update failed with HTTP ${response.status}.`);
  const rows = await response.json();
  return rows[0] ?? null;
}

async function auditReplay(row, eventType, details) {
  const response = await fetch(`${supabaseUrl}/rest/v1/audit_logs`, {
    method: "POST",
    headers: { ...supabaseHeaders(), "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      entity_type: "automation_dead_letter",
      entity_id: row.id,
      event_type: eventType,
      payload: {
        owner_id: process.env.SUPABASE_OWNER_USER_ID ?? null,
        correlation_id: row.correlation_id,
        n8n_execution_id: row.execution_id,
        ...details,
      },
    }),
  });
  if (!response.ok) fail(`Audit insert failed with HTTP ${response.status}.`);
}

async function replayRequest(request, row) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const headers = {
      "x-ai-realtor-secret": automationSecret,
      "x-correlation-id": row.correlation_id,
      "x-n8n-execution-id": row.execution_id,
    };
    if (request.idempotencyKey) headers["Idempotency-Key"] = request.idempotencyKey;
    if (request.method !== "GET") headers["Content-Type"] = "application/json";

    return await fetch(`${appUrl}${request.urlSuffix}`, {
      method: request.method,
      headers,
      body: request.method === "GET" ? undefined : JSON.stringify(request.body ?? {}),
      signal: controller.signal,
      redirect: "error",
    });
  } finally {
    clearTimeout(timeout);
  }
}

function validateReplayPayload(payload, row) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) fail("Encrypted replay payload is not an object.");
  const method = String(payload.method ?? "").toUpperCase();
  if (!new Set(["GET", "POST", "PATCH"]).has(method)) fail(`Replay method ${method || "<missing>"} is not allowed.`);

  const targetPath = String(payload.target_path ?? "");
  if (!isAllowedTarget(targetPath)) fail(`Replay target ${targetPath || "<missing>"} is not allowlisted.`);

  const urlSuffix = String(payload.url_suffix ?? targetPath);
  if (!urlSuffix.startsWith(targetPath) || !urlSuffix.startsWith("/api/") || urlSuffix.includes("://") || urlSuffix.includes("#")) {
    fail("Replay URL suffix is not a safe relative canonical API path.");
  }

  const idempotencyKey = payload.idempotency_key ?? row.idempotency_key ?? null;
  if (method !== "GET" && (!idempotencyKey || typeof idempotencyKey !== "string")) {
    fail("State-changing replay is blocked because the original Idempotency-Key is missing.");
  }
  if (idempotencyKey && !/^[A-Za-z0-9._:/-]{1,512}$/.test(idempotencyKey)) fail("Replay Idempotency-Key is invalid.");

  return {
    method,
    targetPath,
    urlSuffix,
    idempotencyKey,
    body: payload.body ?? null,
  };
}

function isAllowedTarget(path) {
  const staticTargets = new Set([
    "/api/ai/reply",
    "/api/dashboard",
    "/api/leads",
    "/api/leads/inbound",
    "/api/owner/daily-summary",
    "/api/viewings",
  ]);
  return staticTargets.has(path) || /^\/api\/viewings\/[0-9a-fA-F-]{36}\/(cancel|complete)$/.test(path);
}

function decryptReplayPayload(payload, key) {
  if (!payload || payload.v !== 1 || payload.alg !== "aes-256-gcm") fail("Unsupported DLQ ciphertext envelope.");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(payload.iv, "base64"));
    decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, "base64")),
      decipher.final(),
    ]);
    return JSON.parse(plaintext.toString("utf8"));
  } catch {
    fail("DLQ payload decryption/authentication failed.");
  }
}

function parseKey(encoded) {
  const trimmed = encoded.trim();
  const key = /^[a-fA-F0-9]{64}$/.test(trimmed) ? Buffer.from(trimmed, "hex") : Buffer.from(trimmed, "base64");
  if (key.length !== 32) fail("DLQ_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  return key;
}

function supabaseHeaders() {
  return { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` };
}

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) fail(`${name} is required.`);
  return value;
}

function printMetadata(metadata) {
  for (const [key, value] of Object.entries(metadata)) console.log(`${key}: ${String(value)}`);
}

function safeError(error) {
  if (error instanceof Error && error.name === "AbortError") return "timeout";
  return error instanceof Error ? error.name : "unknown_error";
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
