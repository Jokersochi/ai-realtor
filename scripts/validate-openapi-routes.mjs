import { readFile, readdir } from "node:fs/promises";
import { resolve, relative, sep } from "node:path";

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete", "head", "options", "trace"]);
const STATE_CHANGING_METHODS = new Set(["post", "put", "patch", "delete"]);
const specPath = resolve(process.argv[2] ?? "/tmp/ai-realtor-openapi.json");
const appDir = resolve(process.argv[3] ?? "apps/web/app");

const spec = JSON.parse(await readFile(specPath, "utf8"));
const routeFiles = await findRouteFiles(appDir);
const implementation = new Map();

for (const file of routeFiles) {
  const source = await readFile(file, "utf8");
  const routePath = toOpenApiPath(appDir, file);
  const methods = [...source.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)]
    .map((match) => match[1].toLowerCase());

  if (methods.length === 0) {
    throw new Error(`No exported HTTP method found in ${relative(process.cwd(), file)}`);
  }

  const authModes = inferAuthModes(source);
  for (const method of methods) {
    const key = `${method.toUpperCase()} ${routePath}`;
    if (implementation.has(key)) throw new Error(`Duplicate implemented operation: ${key}`);
    implementation.set(key, { authModes, file });
  }
}

const contract = new Map();
const operationIds = new Set();

for (const [routePath, pathItem] of Object.entries(spec.paths ?? {})) {
  for (const [method, operation] of Object.entries(pathItem ?? {})) {
    if (!HTTP_METHODS.has(method)) continue;
    const key = `${method.toUpperCase()} ${routePath}`;
    if (contract.has(key)) throw new Error(`Duplicate contract operation: ${key}`);
    contract.set(key, operation);

    if (!operation.operationId) throw new Error(`${key} has no operationId`);
    if (operationIds.has(operation.operationId)) throw new Error(`Duplicate operationId: ${operation.operationId}`);
    operationIds.add(operation.operationId);
    if (!operation.responses || Object.keys(operation.responses).length === 0) {
      throw new Error(`${key} has no responses`);
    }
  }
}

const failures = [];

for (const key of implementation.keys()) {
  if (!contract.has(key)) failures.push(`Missing from OpenAPI: ${key}`);
}
for (const key of contract.keys()) {
  if (!implementation.has(key)) failures.push(`Missing from Next.js routes: ${key}`);
}

for (const [key, implemented] of implementation) {
  const operation = contract.get(key);
  if (!operation) continue;

  const declaredModes = normalizeModes(operation["x-auth-modes"]);
  if (!sameValues(implemented.authModes, declaredModes)) {
    failures.push(
      `${key} auth drift: route=${implemented.authModes.join("|")} contract=${declaredModes.join("|") || "missing"}`,
    );
  }

  const declaredSchemes = normalizeSecuritySchemes(operation.security);
  const expectedSchemes = implemented.authModes.flatMap((mode) => {
    if (mode === "owner") return ["ownerSession"];
    if (mode === "automation") return ["automationSecret"];
    return [];
  }).sort();

  if (!sameValues(expectedSchemes, declaredSchemes)) {
    failures.push(
      `${key} security drift: expected=${expectedSchemes.join("|") || "none"} contract=${declaredSchemes.join("|") || "none"}`,
    );
  }

  const method = key.split(" ", 1)[0].toLowerCase();
  const ownerSameOriginRequired = implemented.authModes.includes("owner") && STATE_CHANGING_METHODS.has(method);
  if (ownerSameOriginRequired && operation["x-owner-same-origin-required"] !== true) {
    failures.push(`${key} must declare x-owner-same-origin-required: true`);
  }
  if (!ownerSameOriginRequired && operation["x-owner-same-origin-required"] === true) {
    failures.push(`${key} declares an owner same-origin requirement that the route does not enforce`);
  }
}

if (failures.length > 0) {
  throw new Error(`OpenAPI route validation failed:\n- ${failures.join("\n- ")}`);
}

console.log(`OpenAPI route contract OK: ${contract.size} operations across ${Object.keys(spec.paths ?? {}).length} paths.`);

async function findRouteFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await findRouteFiles(path));
    if (entry.isFile() && entry.name === "route.ts") files.push(path);
  }
  return files.sort();
}

function toOpenApiPath(root, file) {
  const route = relative(root, file)
    .split(sep)
    .slice(0, -1)
    .map((segment) => {
      const optionalCatchAll = segment.match(/^\[\[\.\.\.(.+)\]\]$/);
      if (optionalCatchAll) return `{${optionalCatchAll[1]}}`;
      const catchAll = segment.match(/^\[\.\.\.(.+)\]$/);
      if (catchAll) return `{${catchAll[1]}}`;
      const dynamic = segment.match(/^\[(.+)\]$/);
      return dynamic ? `{${dynamic[1]}}` : segment;
    })
    .join("/");
  return `/${route}`;
}

function inferAuthModes(source) {
  if (/\brequireUserOrAutomation\s*\(/.test(source)) return ["automation", "owner"];
  if (/\brequireAutomationSecret\s*\(/.test(source)) return ["automation"];
  if (/\brequireUserForRequest\s*\(|\brequireUser\s*\(/.test(source)) return ["owner"];
  return ["public"];
}

function normalizeModes(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((mode) => typeof mode === "string"))].sort();
}

function normalizeSecuritySchemes(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.flatMap((requirement) => Object.keys(requirement ?? {})))].sort();
}

function sameValues(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
