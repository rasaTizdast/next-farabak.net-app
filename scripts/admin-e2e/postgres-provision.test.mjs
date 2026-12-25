import assert from "node:assert/strict";
import { test } from "node:test";
import { provisionPostgres } from "./postgres-provision.mjs";

for (const workerId of ["../escape", "UPPER", "", "waytoolongworkerid"]) {
  test(`rejects unsafe worker identifier ${workerId}`, async () => {
    await assert.rejects(provisionPostgres({ binDirectory: process.cwd(), workerId }));
  });
}
test("requires an absolute binary directory", async () => {
  await assert.rejects(provisionPostgres({ binDirectory: ".", workerId: "a" }));
});
