import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { parseRunnerArgs, runIntegration } from "./run.mjs";

test("an interrupt waits for the direct worker to finish teardown and returns an interrupted status", async () => {
  const child = new EventEmitter();
  const signals = new EventEmitter();
  const requests = [];
  child.exitCode = null;
  child.send = (message) => requests.push(message);
  child.kill = () => assert.fail("the worker was terminated before it could clean up");
  let args;
  const result = runIntegration(
    parseRunnerArgs([], {}),
    {},
    {
      signals,
      spawnChild: (_command, forwarded, options) => {
        args = forwarded;
        assert.ok(options.stdio.includes("ipc"));
        return child;
      },
    }
  );
  assert.equal(args.length, 1);
  assert.match(args[0], /http-access\.integration\.test\.mjs$/);
  signals.emit("SIGINT");
  signals.emit("SIGTERM");
  assert.deepEqual(requests, [{ type: "interrupt" }]);
  let settled = false;
  result.then(() => {
    settled = true;
  });
  await Promise.resolve();
  assert.equal(settled, false);
  child.emit("message", { type: "teardown", result: "passed" });
  child.emit("close", 0);
  assert.equal(await result, 130);
  assert.equal(signals.listenerCount("SIGTERM"), 0);
  assert.equal(signals.listenerCount("SIGINT"), 0);
});

test("preserves each explicit artifact run's submitted spec order, retries, outcome and teardown", async (t) => {
  const artifactDir = await mkdtemp(path.join(tmpdir(), "farabak-run-record-"));
  t.after(() => rm(artifactDir, { recursive: true, force: true }));
  const spec = "cypress/e2e/admin/z.cy.ts,cypress/e2e/admin/a.cy.ts";
  const run = async (code, teardown) => {
    const child = new EventEmitter();
    const result = runIntegration(
      parseRunnerArgs(["--artifact-dir", artifactDir, "--spec", spec], {}),
      {},
      {
        signals: new EventEmitter(),
        spawnChild: () => child,
      }
    );
    child.emit("message", {
      type: "cypress",
      spec,
      retries: 0,
      password: "must-never-be-recorded",
    });
    if (teardown) child.emit("message", { type: "teardown", result: teardown });
    child.emit("close", code);
    return result;
  };
  assert.equal(await run(0, "passed"), 0);
  await assert.rejects(run(0), /without confirmed teardown/);
  const records = await Promise.all(
    (await readdir(artifactDir)).map(async (name) => {
      const record = JSON.parse(await readFile(path.join(artifactDir, name), "utf8"));
      assert.deepEqual(record.forwardedSpecs, [
        "cypress/e2e/admin/z.cy.ts",
        "cypress/e2e/admin/a.cy.ts",
      ]);
      assert.equal(record.retries, 0);
      assert.equal(JSON.stringify(record).includes("must-never-be-recorded"), false);
      return [record.outcome, record.teardown, record.exitCode];
    })
  );
  assert.deepEqual(records.sort(), [
    ["failed", "unverified", 1],
    ["passed", "passed", 0],
  ]);
});

test("runner accepts explicit local dependencies and admin spec", () => {
  const options = parseRunnerArgs([
    "--postgres-bin",
    "C:\\Program Files\\PostgreSQL\\17\\bin",
    "--storage-root",
    "C:\\test\\s3rver",
    "--worker",
    "access",
    "--browser",
    "electron",
    "--spec",
    "cypress/e2e/admin/access.cy.ts",
    "--artifact-dir",
    "C:\\test\\artifacts",
  ]);

  assert.equal(options.worker, "access");
  assert.equal(options.browser, "electron");
  assert.equal(options.spec, "cypress/e2e/admin/access.cy.ts");
  assert.equal(options.postgresBin, "C:\\Program Files\\PostgreSQL\\17\\bin");
  assert.equal(options.storageRoot, "C:\\test\\s3rver");
  assert.equal(options.artifactDir, "C:\\test\\artifacts");
});

test("runner accepts an ordered comma-separated list of safe admin specs", () => {
  const spec = "cypress/e2e/admin/catalog*.cy.ts,cypress/e2e/admin/category-*.cy.ts";
  const options = parseRunnerArgs(["--spec", spec]);

  assert.equal(options.spec, spec);
  assert.throws(
    () => parseRunnerArgs(["--spec", `${spec},cypress/e2e/admin/../legacy.cy.ts`]),
    /Invalid admin spec/
  );
});

test("runner rejects unknown flags and missing values", () => {
  assert.throws(() => parseRunnerArgs(["--unknown"]), /Unknown admin E2E option/);
  assert.throws(() => parseRunnerArgs(["--browser"]), /requires a value/);
});

test("runner rejects unsafe worker, browser, spec and relative dependency paths", () => {
  assert.throws(() => parseRunnerArgs(["--worker", "../db"]), /Invalid worker/);
  assert.throws(() => parseRunnerArgs(["--browser", "../../chrome"]), /Invalid browser/);
  assert.throws(
    () => parseRunnerArgs(["--spec", "cypress/e2e/legacy.cy.ts"]),
    /Invalid admin spec/
  );
  assert.throws(
    () => parseRunnerArgs(["--spec", "cypress/e2e/admin/../legacy.cy.ts"]),
    /Invalid admin spec/
  );
  assert.throws(() => parseRunnerArgs(["--postgres-bin", "relative"]), /absolute directory path/);
});

test("runner help does not require local service paths", () => {
  assert.deepEqual(parseRunnerArgs(["--help"]), { help: true });
});

test("runner accepts pnpm's forwarded argument separator", () => {
  const options = parseRunnerArgs([
    "--",
    "--postgres-bin",
    "C:\\Program Files\\PostgreSQL\\17\\bin",
    "--storage-root",
    "C:\\test\\s3rver",
  ]);
  assert.equal(options.postgresBin, "C:\\Program Files\\PostgreSQL\\17\\bin");
});
