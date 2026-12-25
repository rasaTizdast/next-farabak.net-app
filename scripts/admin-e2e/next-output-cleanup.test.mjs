import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { removeOwnedNextOutput } from "./next-output-cleanup.mjs";

test("removes only the owned Next output and its two generated tsconfig entries", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "farabak-next-cleanup-test-"));
  const outputName = ".next-admin-e2e-Ab12Cd";
  const outputDir = path.join(projectRoot, outputName);
  const manifestPath = path.join(projectRoot, "owner.json");
  const runId = "a".repeat(24);
  const workerId = "unit";
  const initialConfig = [
    "{",
    '  "compilerOptions": {},',
    '  "include": [',
    '    ".next/types/**/*.ts",',
    '    ".next/dev/types/**/*.ts",',
    `    "${outputName}/types/**/*.ts",`,
    `    "${outputName}/dev/types/**/*.ts"`,
    "  ],",
    '  "exclude": ["node_modules"]',
    "}",
    "",
  ].join("\n");

  try {
    await mkdir(outputDir);
    await writeFile(path.join(outputDir, "generated.js"), "generated");
    await writeFile(manifestPath, JSON.stringify({ runId, workerId, outputName }));
    await writeFile(path.join(projectRoot, "tsconfig.json"), initialConfig);

    const result = await removeOwnedNextOutput({
      projectRoot,
      outputDir,
      manifestPath,
      runId,
      workerId,
    });

    assert.equal(result.removedReferences, 2);
    await assert.rejects(readFile(path.join(outputDir, "generated.js")));
    const config = await readFile(path.join(projectRoot, "tsconfig.json"), "utf8");
    assert.match(config, /"\.next\/dev\/types\/\*\*\/\*\.ts"/);
    assert.doesNotMatch(config, /\.next-admin-e2e-/);
    assert.doesNotThrow(() => JSON.parse(config));
  } finally {
    await rm(projectRoot, { recursive: true, force: true });
  }
});

test("refuses to remove a Next output with a mismatched owner manifest", async () => {
  const projectRoot = await mkdtemp(path.join(tmpdir(), "farabak-next-cleanup-test-"));
  const outputName = ".next-admin-e2e-Ab12Cd";
  const outputDir = path.join(projectRoot, outputName);
  const manifestPath = path.join(projectRoot, "owner.json");
  try {
    await mkdir(outputDir);
    await writeFile(path.join(projectRoot, "tsconfig.json"), '{ "include": [] }');
    await writeFile(
      manifestPath,
      JSON.stringify({ runId: "b".repeat(24), workerId: "unit", outputName })
    );
    await assert.rejects(
      removeOwnedNextOutput({
        projectRoot,
        outputDir,
        manifestPath,
        runId: "a".repeat(24),
        workerId: "unit",
      }),
      /did not match/
    );
    assert.equal((await readFile(manifestPath, "utf8")).length > 0, true);
  } finally {
    await rm(projectRoot, { recursive: true, force: true });
  }
});
