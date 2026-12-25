import assert from "node:assert/strict";
import { test } from "node:test";

const original = process.env.ADMIN_E2E_NEXT_DIST_DIR;
test("Next uses the default output directory unless explicitly isolated", async () => {
  delete process.env.ADMIN_E2E_NEXT_DIST_DIR;
  const config = await import("../../next.config.mjs?default-check");
  assert.equal(config.default.distDir, undefined);
});
test("Next accepts only a dedicated test output name", async () => {
  process.env.ADMIN_E2E_NEXT_DIST_DIR = ".next-admin-e2e-Ab12Cd";
  const config = await import("../../next.config.mjs?test-check");
  assert.equal(config.default.distDir, ".next-admin-e2e-Ab12Cd");
  process.env.ADMIN_E2E_NEXT_DIST_DIR = "../unsafe";
  await assert.rejects(import("../../next.config.mjs?unsafe-check"));
});
test.after(() => {
  if (original === undefined) delete process.env.ADMIN_E2E_NEXT_DIST_DIR;
  else process.env.ADMIN_E2E_NEXT_DIST_DIR = original;
});
