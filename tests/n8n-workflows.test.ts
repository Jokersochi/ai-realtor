import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const workflowsDir = fileURLToPath(new URL("../n8n/workflows/", import.meta.url));
const legacyRootPayloadAccess = /\$json\.(?:leads|viewings|metrics|viewing|reply)\b/g;

function readWorkflows() {
  return readdirSync(workflowsDir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => ({
      file,
      source: readFileSync(join(workflowsDir, file), "utf8"),
    }));
}

describe("n8n workflows", () => {
  it("contain valid JSON", () => {
    const invalid = readWorkflows().flatMap(({ file, source }) => {
      try {
        JSON.parse(source);
        return [];
      } catch (error) {
        return [`${file}: ${String(error)}`];
      }
    });

    expect(invalid).toEqual([]);
  });

  it("consume API payload fields through the canonical data envelope", () => {
    const offenders = readWorkflows().flatMap(({ file, source }) =>
      [...source.matchAll(legacyRootPayloadAccess)].map(
        (match) => `${file}: ${match[0]}`,
      ),
    );

    expect(offenders).toEqual([]);
  });

  it("keeps the known API response chains on canonical data fields", () => {
    const sources = new Map(
      readWorkflows().map(({ file, source }) => [file, source]),
    );
    const expectedReferences = [
      ["daily-report.json", "$json.data.metrics"],
      ["viewing-scheduler.json", "$json.data.leads"],
      ["reminders.json", "$json.data.viewings"],
      ["post-viewing.json", "$json.data.viewings"],
      ["post-viewing.json", "$json.data.viewing.lead_id"],
      ["post-viewing.json", "$json.data.viewing.status"],
    ];
    const missing = expectedReferences.flatMap(([file, reference]) =>
      sources.get(file)?.includes(reference) ? [] : [`${file}: ${reference}`],
    );

    expect(missing).toEqual([]);
  });
});
