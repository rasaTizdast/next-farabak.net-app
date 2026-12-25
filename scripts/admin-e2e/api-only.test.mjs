import assert from "node:assert/strict";
import { test } from "node:test";

import { parseRunnerArgs } from "./run.mjs";

test("runner accepts API-only mode and rejects duplicate flags", () => {
  const options = parseRunnerArgs(["--api-only"]);
  assert.equal(options.apiOnly, true);
  assert.throws(() => parseRunnerArgs(["--api-only", "--api-only"]), /Duplicate admin E2E option/);
});
