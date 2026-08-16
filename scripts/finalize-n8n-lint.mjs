import { readFileSync, writeFileSync } from "node:fs";

const file = "tests/n8n-workflows.test.ts";
let source = readFileSync(file, "utf8");
source = source.replace("parameters?: Record<string, any>;", "parameters?: Record<string, unknown>;");
if (source.includes("Record<string, any>")) throw new Error("Explicit any remains in n8n workflow tests");
writeFileSync(file, source);
