import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const workflowsDir = fileURLToPath(new URL("../n8n/workflows/", import.meta.url));
const expectedWorkflowFiles = [
  "daily-report.json",
  "inbound-lead.json",
  "post-viewing.json",
  "reminders.json",
  "viewing-scheduler.json",
];

function readWorkflows() {
  return readdirSync(workflowsDir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => {
      const source = readFileSync(join(workflowsDir, file), "utf8");
      return { file, source, workflow: JSON.parse(source) as Workflow };
    });
}

type Workflow = {
  active?: boolean;
  nodes?: Array<{
    name?: string;
    type?: string;
    parameters?: Record<string, any>;
    retryOnFail?: boolean;
    maxTries?: number;
  }>;
};

function headerNames(node: NonNullable<Workflow["nodes"]>[number]) {
  const parameters = node.parameters?.headerParameters as
    | { parameters?: Array<{ name?: string }> }
    | undefined;
  return new Set(
    (parameters?.parameters ?? [])
      .map((header) => header.name?.toLowerCase())
      .filter((name): name is string => Boolean(name)),
  );
}

function isAppHttpNode(node: NonNullable<Workflow["nodes"]>[number]) {
  return node.type === "n8n-nodes-base.httpRequest";
}

function urlSource(node: NonNullable<Workflow["nodes"]>[number]) {
  return String(node.parameters?.url ?? "");
}

describe("n8n workflows", () => {
  it("contain exactly the expected valid JSON workflows", () => {
    const workflows = readWorkflows();
    expect(workflows.map(({ file }) => file)).toEqual(expectedWorkflowFiles);
  });

  it("remain inactive in source control until staging sign-off", () => {
    const active = readWorkflows()
      .filter(({ workflow }) => workflow.active !== false)
      .map(({ file }) => file);
    expect(active).toEqual([]);
  });

  it("do not use workflow static data for business dedupe", () => {
    const offenders = readWorkflows()
      .filter(({ source }) => source.includes("$getWorkflowStaticData"))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it("do not contain legacy reliability URLs or plaintext runtime secrets", () => {
    const forbidden = [
      "ALERT_API_BASE_URL",
      "DLQ_API_BASE_URL",
      "TELEGRAM_BOT_TOKEN",
      "DLQ_ENCRYPTION_KEY",
      "N8N_WEBHOOK_SECRET",
    ];
    const offenders = readWorkflows().flatMap(({ file, source }) =>
      forbidden.filter((token) => source.includes(token)).map((token) => `${file}: ${token}`),
    );
    expect(offenders).toEqual([]);
  });

  it("uses only the canonical app base URL for HTTP requests", () => {
    const offenders = readWorkflows().flatMap(({ file, workflow }) =>
      (workflow.nodes ?? [])
        .filter(isAppHttpNode)
        .filter((node) => {
          const url = urlSource(node);
          return !url.includes("AI_REALTOR_APP_URL") || !url.includes("/api/");
        })
        .map((node) => `${file}: ${node.name ?? "unnamed"}`),
    );
    expect(offenders).toEqual([]);
  });

  it("propagates correlation and execution headers on every app HTTP request", () => {
    const offenders = readWorkflows().flatMap(({ file, workflow }) =>
      (workflow.nodes ?? [])
        .filter(isAppHttpNode)
        .filter((node) => {
          const headers = headerNames(node);
          return !headers.has("x-correlation-id") || !headers.has("x-n8n-execution-id");
        })
        .map((node) => `${file}: ${node.name ?? "unnamed"}`),
    );
    expect(offenders).toEqual([]);
  });

  it("requires Idempotency-Key on every state-changing app request except the terminal sink", () => {
    const offenders = readWorkflows().flatMap(({ file, workflow }) =>
      (workflow.nodes ?? [])
        .filter(isAppHttpNode)
        .filter((node) => !urlSource(node).includes("/api/ops/n8n-failures"))
        .filter((node) => {
          const method = String(node.parameters?.method ?? "GET");
          return method === "POST" || method === "PATCH" || method.includes("_request.method");
        })
        .filter((node) => !headerNames(node).has("idempotency-key"))
        .map((node) => `${file}: ${node.name ?? "unnamed"}`),
    );
    expect(offenders).toEqual([]);
  });

  it("bounds every app HTTP request to a 15 second timeout", () => {
    const offenders = readWorkflows().flatMap(({ file, workflow }) =>
      (workflow.nodes ?? [])
        .filter(isAppHttpNode)
        .filter((node) => Number((node.parameters?.options as { timeout?: number } | undefined)?.timeout) !== 15000)
        .map((node) => `${file}: ${node.name ?? "unnamed"}`),
    );
    expect(offenders).toEqual([]);
  });

  it("contains an explicit transient-only retry classifier and terminal DLQ branch", () => {
    const offenders = readWorkflows().flatMap(({ file, source, workflow }) => {
      const compact = source.replace(/\s+/g, "");
      const hasRetryClassifier =
        compact.includes("transportError") &&
        compact.includes("status===429") &&
        compact.includes("status>=500") &&
        compact.includes("can_retry") &&
        compact.includes("_attempt<3") &&
        compact.includes("retry_after_seconds");
      const hasDlq = source.includes("/api/ops/n8n-failures");
      const hasStopAndError = (workflow.nodes ?? []).some(
        (node) => node.type === "n8n-nodes-base.stopAndError",
      );
      return hasRetryClassifier && hasDlq && hasStopAndError ? [] : [file];
    });
    expect(offenders).toEqual([]);
  });

  it("never configures a built-in retry loop above three attempts", () => {
    const offenders = readWorkflows().flatMap(({ file, workflow }) =>
      (workflow.nodes ?? [])
        .filter((node) => node.retryOnFail === true && Number(node.maxTries ?? 0) > 3)
        .map((node) => `${file}: ${node.name ?? "unnamed"}`),
    );
    expect(offenders).toEqual([]);
  });
});
