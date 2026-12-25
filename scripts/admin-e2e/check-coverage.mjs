import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const CLASSIFIED_STATUSES = new Set(["passed", "blocked", "failed", "not-applicable"]);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function parseCsv(contents) {
  const parsedRows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < contents.length; index += 1) {
    const character = contents[index];

    if (inQuotes) {
      if (character === '"' && contents[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        inQuotes = false;
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      inQuotes = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) parsedRows.push(row);
      row = [];
      if (character === "\r" && contents[index + 1] === "\n") index += 1;
    } else {
      field += character;
    }
  }

  if (inQuotes) throw new Error("CSV ended inside a quoted field");
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== "")) parsedRows.push(row);
  }
  if (parsedRows.length === 0) return [];

  const headers = parsedRows
    .shift()
    .map((header, index) => (index === 0 ? header.replace(/^\uFEFF/, "").trim() : header.trim()));
  if (new Set(headers).size !== headers.length) throw new Error("CSV contains duplicate headers");

  return parsedRows.map((values, rowIndex) => {
    if (values.length !== headers.length) {
      throw new Error(
        `CSV row ${rowIndex + 2} has ${values.length} fields; expected ${headers.length}`
      );
    }
    return Object.fromEntries(headers.map((header, index) => [header, values[index]]));
  });
}

export function canonicalizeApiPath(value) {
  let apiPath = String(value ?? "").trim();
  const apiIndex = apiPath.indexOf("/api/");
  if (apiIndex >= 0) apiPath = apiPath.slice(apiIndex);
  apiPath = apiPath.split(/[?#]/, 1)[0];
  apiPath = apiPath.replace(/\$\{[^}]+\}/g, "{}");
  apiPath = apiPath
    .replace(/\/\[\[\.\.\.[^\]]+\]\]/g, "/{}")
    .replace(/\/\[\.\.\.[^\]]+\]/g, "/{}")
    .replace(/\[[^\]]+\]/g, "{}")
    .replace(/\{[^}]+\}/g, "{}")
    .replace(/\/+/g, "/");
  if (apiPath.length > 1) apiPath = apiPath.replace(/\/+$/, "");
  return apiPath;
}

export function extractApiPaths(value) {
  const matches = String(value ?? "").match(/\/api\/[^\s,;]+/g) ?? [];
  const paths = new Set();
  for (const match of matches) {
    let variants = [match.replace(/[.)]+$/, "")];
    for (const optional of match.matchAll(/\[(\/[^\]]+)\]/g)) {
      variants = variants.flatMap((variant) => [
        variant.replace(optional[0], ""),
        variant.replace(optional[0], optional[1]),
      ]);
    }
    for (const variant of variants) paths.add(canonicalizeApiPath(variant));
  }
  return [...paths];
}

export function extractHttpMethods(value) {
  return [
    ...new Set(
      String(value ?? "")
        .toUpperCase()
        .match(/\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g) ?? []
    ),
  ];
}

export function findExportedMethods(source) {
  const cleanSource = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const methods = new Set();

  for (const match of cleanSource.matchAll(
    /\bexport\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s*\(/g
  )) {
    methods.add(match[1]);
  }
  for (const match of cleanSource.matchAll(
    /\bexport\s+const\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g
  )) {
    methods.add(match[1]);
  }
  for (const match of cleanSource.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
    for (const entry of match[1].split(",")) {
      const parts = entry.trim().split(/\s+as\s+/i);
      const exportedName = parts.at(-1)?.trim();
      if (HTTP_METHODS.has(exportedName)) methods.add(exportedName);
    }
  }

  return methods;
}

export function auditLedger(rows, { routeIndex, existingTestPaths, fileExists }) {
  const errors = [];
  const seenScenarioIds = new Set();

  for (const [index, row] of rows.entries()) {
    const label = row.scenario_id?.trim() || `row ${index + 2}`;
    const status = row.status?.trim().toLowerCase();

    if (!row.scenario_id?.trim()) errors.push(`${label}: missing scenario_id`);
    if (row.scenario_id && seenScenarioIds.has(row.scenario_id)) {
      errors.push(`${label}: duplicate scenario_id`);
    }
    if (row.scenario_id) seenScenarioIds.add(row.scenario_id);
    if (!CLASSIFIED_STATUSES.has(status))
      errors.push(`${label}: unclassified status ${status || "(empty)"}`);

    if (status === "passed") {
      for (const field of ["test_path", "test_title", "layer", "evidence", "owner"]) {
        if (!row[field]?.trim()) errors.push(`${label}: missing ${field}`);
      }
    }
    if ((status === "blocked" || status === "failed") && !row.evidence?.trim()) {
      errors.push(`${label}: ${status} scenario has no evidence`);
    }

    const testPaths = String(row.test_path ?? "")
      .split(/;|\s+and\s+/i)
      .map((testPath) => testPath.trim().replaceAll("\\", "/"))
      .filter(Boolean);
    for (const testPath of testPaths) {
      const exists = fileExists ? fileExists(testPath) : existingTestPaths?.has(testPath);
      if (!exists) errors.push(`${label}: test path does not exist: ${testPath}`);
    }

    const apiPaths = extractApiPaths(row.api_path);
    const methods = extractHttpMethods(row.http_method);
    const availableMethods = new Set();
    for (const apiPath of apiPaths) {
      const routeMethods = findRouteMethodsForPath(routeIndex, apiPath);
      if (!routeMethods) {
        errors.push(`${label}: API path has no route handler: ${apiPath}`);
        continue;
      }
      for (const method of routeMethods) availableMethods.add(method);
    }
    if (apiPaths.length === 1 && methods.length === 1 && !availableMethods.has(methods[0])) {
      errors.push(`${label}: route does not export ${methods[0]}`);
    } else if (
      apiPaths.length > 0 &&
      methods.length > 0 &&
      !methods.some((method) => availableMethods.has(method))
    ) {
      errors.push(`${label}: no declared HTTP method is exported by the mapped routes`);
    }
  }

  return { errors, scenarioCount: rows.length };
}

export function scanSpecMarkers(files) {
  const findings = [];
  const markerPatterns = [
    {
      kind: "focused",
      pattern: /\b(?:describe|suite|it|test)\.only\s*\(|\b(?:fit|fdescribe|ftest)\s*\(/g,
    },
    {
      kind: "skipped",
      pattern: /\b(?:describe|suite|it|test)\.skip\s*\(|\b(?:xit|xdescribe|xtest)\s*\(/g,
    },
  ];

  for (const file of files) {
    for (const marker of markerPatterns) {
      for (const match of file.source.matchAll(marker.pattern)) {
        const line = file.source.slice(0, match.index).split("\n").length;
        findings.push({ kind: marker.kind, path: file.path, line });
      }
    }
  }

  return findings;
}

function walkFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (![".next", "node_modules", ".git"].includes(entry.name))
        files.push(...walkFiles(absolutePath));
    } else {
      files.push(absolutePath);
    }
  }
  return files;
}

function discoverRouteIndex(root) {
  const apiRoot = path.join(root, "src", "app", "api");
  const routeIndex = new Map();
  const routeFiles = walkFiles(apiRoot).filter((file) =>
    /[/\\]route\.(?:tsx?|[cm]?js)$/.test(file)
  );

  for (const file of routeFiles) {
    const relativePath = path.relative(apiRoot, file).split(path.sep).join("/");
    const routePath = canonicalizeApiPath(
      `/api/${relativePath.replace(/\/route\.(?:tsx?|[cm]?js)$/, "")}`
    );
    routeIndex.set(routePath, findExportedMethods(readFileSync(file, "utf8")));
  }

  return routeIndex;
}

function discoverTestFiles(root) {
  const testRoot = path.join(root, "cypress", "e2e", "admin");
  return walkFiles(testRoot)
    .filter((file) => file.endsWith(".cy.ts"))
    .map((file) => ({
      path: path.relative(root, file).split(path.sep).join("/"),
      source: readFileSync(file, "utf8"),
    }));
}

function collectLedgerRouteMethods(rows, routeIndex) {
  const ledgerRoutes = new Map();
  for (const row of rows) {
    const apiPaths = extractApiPaths(row.api_path);
    const methods = extractHttpMethods(row.http_method);
    for (const apiPath of apiPaths) {
      if (!ledgerRoutes.has(apiPath)) ledgerRoutes.set(apiPath, new Set());
      const routeMethods = findRouteMethodsForPath(routeIndex, apiPath) ?? new Set();
      for (const method of methods) {
        if (routeMethods.has(method)) ledgerRoutes.get(apiPath).add(method);
      }
    }
  }
  return ledgerRoutes;
}

function discoverUiApiPaths(root) {
  const sourceRoots = ["src/app/admin", "src/hooks", "src/context", "src/helpers"].map((relative) =>
    path.join(root, relative)
  );
  const files = sourceRoots.flatMap((sourceRoot) => walkFiles(sourceRoot));
  const paths = new Set();

  for (const file of files) {
    if (!/\.(?:tsx?|jsx?)$/.test(file) || /\.(?:test|spec)\.[jt]sx?$/.test(file)) continue;
    const source = readFileSync(file, "utf8");
    const strings = [
      ...source.matchAll(/"([^"\n]*\/api\/[^"\n]*)"/g),
      ...source.matchAll(/'([^'\n]*\/api\/[^'\n]*)'/g),
      ...source.matchAll(/`([^`\n]*\/api\/[^`\n]*)`/g),
    ];
    for (const match of strings) {
      const apiPath = canonicalizeApiPath(match[1].replace(/[.)]+$/, ""));
      if (apiPath.startsWith("/api/")) paths.add(apiPath);
    }
  }

  return paths;
}

function routeExistsForReference(routeIndex, apiPath) {
  return Boolean(findRouteMethodsForPath(routeIndex, apiPath));
}

function findRouteMethodsForPath(routeIndex, apiPath) {
  if (routeIndex.has(apiPath)) return routeIndex.get(apiPath);
  const requestedSegments = apiPath.split("/");
  for (const [routePath, methods] of routeIndex) {
    const routeSegments = routePath.split("/");
    if (
      routeSegments.length === requestedSegments.length &&
      routeSegments.every(
        (segment, index) => segment === "{}" || segment === requestedSegments[index]
      )
    ) {
      return methods;
    }
  }
  if (apiPath.endsWith("/")) {
    const prefix = canonicalizeApiPath(apiPath);
    for (const [routePath, methods] of routeIndex) {
      if (routePath.startsWith(`${prefix}/`)) return methods;
    }
  }
  return undefined;
}

function inspectUnmappedRoutes(routeIndex, ledgerRoutes, uiApiPaths) {
  const relevantRoutePaths = new Set([
    ...[...routeIndex.keys()].filter((routePath) => routePath.startsWith("/api/admin/")),
    ...[...routeIndex.keys()].filter((routePath) =>
      [...uiApiPaths].some((uiPath) =>
        routeExistsForReference(new Map([[routePath, new Set()]]), uiPath)
      )
    ),
  ]);
  const gaps = [];

  for (const routePath of relevantRoutePaths) {
    const exportedMethods = routeIndex.get(routePath) ?? new Set();
    const mappedMethods = ledgerRoutes.get(routePath) ?? new Set();
    for (const method of exportedMethods) {
      if (!mappedMethods.has(method)) gaps.push(`${routePath} ${method}`);
    }
  }

  return gaps.sort();
}

export function runCoverageAudit(root = ROOT) {
  const ledgerPath = path.join(
    root,
    "docs",
    "superpowers",
    "reports",
    "2026-11-28-admin-flow-ledger.csv"
  );
  const rows = parseCsv(readFileSync(ledgerPath, "utf8"));
  const routeIndex = discoverRouteIndex(root);
  const tests = discoverTestFiles(root);
  const report = auditLedger(rows, {
    routeIndex,
    fileExists: (relativePath) => existsSync(path.resolve(root, relativePath)),
  });
  const markers = scanSpecMarkers(tests);
  for (const marker of markers)
    report.errors.push(`${marker.path}:${marker.line}: ${marker.kind} test marker`);

  const ledgerRoutes = collectLedgerRouteMethods(rows, routeIndex);
  const uiApiPaths = discoverUiApiPaths(root);
  const unmappedRoutes = inspectUnmappedRoutes(routeIndex, ledgerRoutes, uiApiPaths);

  return {
    ...report,
    routeFileCount: routeIndex.size,
    adminSpecCount: tests.length,
    uiApiReferenceCount: uiApiPaths.size,
    unmappedRoutes,
  };
}

function printReport(report, strict) {
  console.log(`Ledger scenarios: ${report.scenarioCount}`);
  console.log(`Discovered API route files: ${report.routeFileCount}`);
  console.log(`Admin Cypress specs: ${report.adminSpecCount}`);
  console.log(`API references in Admin/shared source: ${report.uiApiReferenceCount}`);
  console.log(`Handler methods without a mapped scenario: ${report.unmappedRoutes.length}`);

  for (const issue of report.errors) console.error(`ERROR ${issue}`);
  for (const route of report.unmappedRoutes) {
    const write = strict ? console.error : console.warn;
    write(`${strict ? "ERROR" : "UNMAPPED"} ${route}`);
  }
  const incomplete = report.errors.length > 0 || report.unmappedRoutes.length > 0;
  console.log(`Coverage audit: ${incomplete ? (strict ? "FAILED" : "INCOMPLETE") : "passed"}`);
}

function main(args) {
  if (args.includes("--help")) {
    console.log("Usage: node scripts/admin-e2e/check-coverage.mjs [--strict]");
    return 0;
  }
  const strict = args.includes("--strict");
  const report = runCoverageAudit();
  printReport(report, strict);
  return report.errors.length > 0 || (strict && report.unmappedRoutes.length > 0) ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
