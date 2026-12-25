import assert from "node:assert/strict";
import test from "node:test";

import {
  auditLedger,
  canonicalizeApiPath,
  extractApiPaths,
  findExportedMethods,
  parseCsv,
  scanSpecMarkers,
} from "./check-coverage.mjs";

test("parses quoted CSV fields, escaped quotes, and embedded newlines", () => {
  const rows = parseCsv(
    'scenario_id,test_title,evidence\r\nA,"title, with comma","line one\nline two"\r\nB,"say ""hello""",ok\r\n'
  );

  assert.deepEqual(rows, [
    { scenario_id: "A", test_title: "title, with comma", evidence: "line one\nline two" },
    { scenario_id: "B", test_title: 'say "hello"', evidence: "ok" },
  ]);
});

test("canonicalizes bracket and brace parameters and removes query strings", () => {
  assert.equal(
    canonicalizeApiPath("/api/admin/branches/[branchId]/products/[productId]?include=stock"),
    "/api/admin/branches/{}/products/{}"
  );
  assert.equal(
    canonicalizeApiPath("/api/admin/branches/{id}/products/{productId}"),
    "/api/admin/branches/{}/products/{}"
  );
  assert.deepEqual(extractApiPaths("/api/admin/branches/{branchId}/products[/{productId}]"), [
    "/api/admin/branches/{}/products",
    "/api/admin/branches/{}/products/{}",
  ]);
});

test("discovers function, const, and re-exported route methods without comments", () => {
  const source = `
    // export async function OPTIONS() {}
    export async function GET() {}
    export const POST = async () => {};
    export { PATCH, DELETE as DELETE } from "./handlers";
    const PUT = () => {};
  `;

  assert.deepEqual([...findExportedMethods(source)].sort(), ["DELETE", "GET", "PATCH", "POST"]);
});

test("rejects unclassified or incomplete scenarios and missing route methods", () => {
  const rows = [
    {
      scenario_id: "PASS-1",
      status: "passed",
      test_path: "cypress/e2e/admin/example.cy.ts",
      test_title: "persists the exact record",
      layer: "guarded browser and PostgreSQL",
      evidence: "worker passed with exact readback",
      owner: "operations",
      http_method: "POST",
      api_path: "/api/admin/invoices/{invoiceId}/details?detail=true",
    },
    { scenario_id: "UNKNOWN-1", status: "done" },
    {
      scenario_id: "BLOCK-1",
      status: "blocked",
      evidence: "receiver policy is unresolved",
    },
  ];
  const report = auditLedger(rows, {
    routeIndex: new Map([["/api/admin/invoices/{}", new Set(["GET"])]]),
    existingTestPaths: new Set(["cypress/e2e/admin/example.cy.ts"]),
  });

  assert.equal(
    report.errors.some((issue) => issue.includes("UNKNOWN-1: unclassified status")),
    true
  );
  assert.equal(
    report.errors.some((issue) => issue.includes("PASS-1: route does not export POST")),
    true
  );
  assert.equal(
    report.errors.some((issue) => issue.includes("PASS-1: API path has no route handler")),
    true
  );
  assert.equal(
    report.errors.some((issue) => issue.includes("BLOCK-1: blocked scenario has no evidence")),
    false
  );
});

test("requires a reason for blocked scenarios and evidence paths for passed scenarios", () => {
  const report = auditLedger(
    [
      { scenario_id: "PASS-EMPTY", status: "passed", evidence: "present" },
      { scenario_id: "BLOCK-EMPTY", status: "blocked", evidence: "  " },
    ],
    { routeIndex: new Map(), existingTestPaths: new Set() }
  );

  assert.equal(
    report.errors.some((issue) => issue.includes("PASS-EMPTY: missing test_path")),
    true
  );
  assert.equal(
    report.errors.some((issue) => issue.includes("PASS-EMPTY: missing test_title")),
    true
  );
  assert.equal(
    report.errors.some((issue) => issue.includes("BLOCK-EMPTY: blocked scenario has no evidence")),
    true
  );
});

test("finds focused and skipped test markers with source locations", () => {
  const findings = scanSpecMarkers([
    {
      path: "cypress/e2e/admin/broken.cy.ts",
      source: "describe.only('focused', () => { it.skip('skipped', () => {}); });",
    },
  ]);

  assert.equal(findings.length, 2);
  assert.equal(
    findings.some((finding) => finding.kind === "focused"),
    true
  );
  assert.equal(
    findings.some((finding) => finding.kind === "skipped"),
    true
  );
  assert.equal(
    findings.every((finding) => finding.line === 1),
    true
  );
});
