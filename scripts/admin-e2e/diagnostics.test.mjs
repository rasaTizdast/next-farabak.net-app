import assert from "node:assert/strict";
import { test } from "node:test";

import { extractCypressFailureDiagnostic } from "./diagnostics.mjs";

test("keeps Cypress failure details from the middle and the final run summary", () => {
  const diagnostic = [
    ...Array.from({ length: 1_000 }, (_, index) => `passing spec output ${index}`),
    "    1) category hierarchy",
    "       AssertionError: expected the guide paragraph to be visible",
    "        at Context.eval (category-hierarchy.cy.ts:190:32)",
    ...Array.from({ length: 1_000 }, (_, index) => `later spec output ${index}`),
    "    4 of 56 failed",
  ].join("\n");

  const extracted = extractCypressFailureDiagnostic(diagnostic);

  assert.match(extracted, /AssertionError: expected the guide paragraph to be visible/);
  assert.match(extracted, /category-hierarchy\.cy\.ts:190:32/);
  assert.match(extracted, /4 of 56 failed/);
  assert.ok(extracted.length < 20_000);
});

test("returns the available output when Cypress emitted no recognizable failure block", () => {
  const extracted = extractCypressFailureDiagnostic("startup output\nserver did not start");

  assert.equal(extracted, "startup output\nserver did not start");
});
