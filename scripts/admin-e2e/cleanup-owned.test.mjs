import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  realpath,
  rm,
  rmdir,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { cleanupOwnedRun, createOwnedNextOutput } from "./cleanup-owned.mjs";

async function createOwnedRun() {
  const root = await mkdtemp(path.join(os.tmpdir(), "farabak-admin-owned-"));
  const dataDirectory = path.join(root, "data");
  await mkdir(dataDirectory);
  const ownership = {
    runId: "0123456789abcdef01234567",
    workerId: "clean01",
    dataDirectory,
  };
  const manifestPath = path.join(root, "admin-e2e-owner.json");
  await writeFile(manifestPath, JSON.stringify(ownership), { flag: "wx" });
  return { root, dataDirectory, manifestPath, ownership };
}

async function writeServiceManifest(run, overrides = {}) {
  const serviceManifestPath = path.join(run.root, "service-manifest.json");
  await writeFile(
    serviceManifestPath,
    JSON.stringify({
      runId: run.ownership.runId,
      workerId: run.ownership.workerId,
      appOrigin: "http://127.0.0.1:4311",
      storageOrigin: "http://127.0.0.1:4312",
      databasePort: 4313,
      ...overrides,
    }),
    { flag: "wx" }
  );
  return serviceManifestPath;
}

test("removes only the exact stopped, manifest-owned temporary run", async (t) => {
  const run = await createOwnedRun();
  t.after(() => rm(run.root, { recursive: true, force: true }));
  const calls = [];
  const resolvedDataDirectory = await realpath(run.dataDirectory);

  const result = await cleanupOwnedRun({
    manifestPath: run.manifestPath,
    postgresBin: path.join(os.tmpdir(), "postgres-bin"),
    projectRoot: process.cwd(),
    runPgCtl: async (_bin, args) => {
      calls.push(args);
      return { status: 3, stderr: "pg_ctl: no server running" };
    },
    isEndpointInUse: async () => false,
  });

  assert.deepEqual(result, { runId: run.ownership.runId, workerId: run.ownership.workerId });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 3), ["status", "-D", resolvedDataDirectory]);
  await assert.rejects(readFile(run.manifestPath));
});

test("early setup recovery stops only the provisioned run, before a service manifest exists", async (t) => {
  const run = await createOwnedRun();
  const other = await createOwnedRun();
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), "farabak-project-"));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  t.after(() => rm(run.root, { recursive: true, force: true }));
  t.after(() => rm(other.root, { recursive: true, force: true }));
  await writeFile(other.manifestPath, JSON.stringify({ ...other.ownership, workerId: "other" }));
  const data = await realpath(run.dataDirectory);
  const calls = [];
  let running = true;
  const recover = (manifestPath) =>
    cleanupOwnedRun({
      manifestPath,
      expectedOwnership: run.ownership,
      postgresBin: path.join(os.tmpdir(), "postgres-bin"),
      runPgCtl: async (_bin, args) => {
        calls.push(args);
        if (args.includes("stop")) running = false;
        return {
          status: running || args.includes("stop") ? 0 : 3,
          stderr: "pg_ctl: no server running",
        };
      },
    });
  await assert.rejects(
    createOwnedNextOutput({ projectRoot, db: { ...run.ownership, root: run.root } }),
    /service manifest/
  );
  assert.deepEqual(await readdir(projectRoot), []);
  await assert.rejects(recover(other.manifestPath), /provisioned run/);
  assert.deepEqual(calls, []);
  await recover(run.manifestPath);
  assert.deepEqual(calls, [
    ["status", "-D", data],
    ["-D", data, "-m", "fast", "-w", "stop"],
    ["status", "-D", data],
  ]);
  await assert.rejects(readFile(run.manifestPath), { code: "ENOENT" });
  assert.equal(JSON.parse(await readFile(other.manifestPath, "utf8")).workerId, "other");
});

test("cleans an interrupted pre-browser run using its service manifest", async (t) => {
  const run = await createOwnedRun();
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), "farabak-admin-project-"));
  t.after(() => rm(run.root, { recursive: true, force: true }));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  const serviceManifestPath = await writeServiceManifest(run);
  const outputName = ".next-admin-e2e-Ab12Cd";
  const resolvedDataDirectory = await realpath(run.dataDirectory);
  const resolvedProjectRoot = await realpath(projectRoot);
  await mkdir(path.join(projectRoot, outputName));
  await writeFile(
    path.join(run.root, "next-output-manifest.json"),
    JSON.stringify({ runId: run.ownership.runId, workerId: run.ownership.workerId, outputName })
  );

  const calls = [];
  const endpointChecks = [];
  let statusCalls = 0;
  const outputCalls = [];
  await cleanupOwnedRun({
    manifestPath: run.manifestPath,
    postgresBin: path.join(os.tmpdir(), "postgres-bin"),
    projectRoot,
    runPgCtl: async (_bin, args) => {
      calls.push(args);
      if (args[0] === "status") {
        statusCalls += 1;
        return { status: statusCalls === 1 ? 0 : 3, stderr: "pg_ctl: no server running" };
      }
      return { status: 0, stderr: "" };
    },
    isEndpointInUse: async (origin) => {
      endpointChecks.push(origin);
      return false;
    },
    removeNextOutput: async (options) => outputCalls.push(options),
  });

  assert.deepEqual(endpointChecks, [
    "http://127.0.0.1:4311",
    "http://127.0.0.1:4312",
    "http://127.0.0.1:4313",
  ]);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], ["status", "-D", resolvedDataDirectory]);
  assert.deepEqual(calls[1], ["-D", resolvedDataDirectory, "-m", "fast", "-w", "stop"]);
  assert.equal(outputCalls.length, 1);
  assert.equal(outputCalls[0].outputDir, path.join(resolvedProjectRoot, outputName));
  await assert.rejects(readFile(serviceManifestPath));
});

test("retains service ownership evidence when an interrupted app is still live", async (t) => {
  const run = await createOwnedRun();
  t.after(() => rm(run.root, { recursive: true, force: true }));
  const serviceManifestPath = await writeServiceManifest(run);
  const endpointChecks = [];
  let pgCtlCalled = false;

  await assert.rejects(
    cleanupOwnedRun({
      manifestPath: run.manifestPath,
      postgresBin: path.join(os.tmpdir(), "postgres-bin"),
      projectRoot: process.cwd(),
      runPgCtl: async () => {
        pgCtlCalled = true;
        return { status: 3, stderr: "pg_ctl: no server running" };
      },
      isEndpointInUse: async (origin) => {
        endpointChecks.push(origin);
        return origin === "http://127.0.0.1:4311";
      },
    }),
    /still accepting connections/
  );

  assert.deepEqual(endpointChecks, ["http://127.0.0.1:4311"]);
  assert.equal(pgCtlCalled, false);
  assert.equal(JSON.parse(await readFile(serviceManifestPath, "utf8")).runId, run.ownership.runId);
  assert.equal(await readFile(run.manifestPath, "utf8").then(Boolean), true);
});

test("stops the marked PostgreSQL cluster before removing its directory", async (t) => {
  const run = await createOwnedRun();
  t.after(() => rm(run.root, { recursive: true, force: true }));
  const calls = [];
  const endpointChecks = [];
  let statusCalls = 0;
  const resolvedDataDirectory = await realpath(run.dataDirectory);
  await writeFile(
    path.join(run.root, "browser-manifest.json"),
    JSON.stringify({
      appOrigin: "http://127.0.0.1:4311",
      storageOrigin: "http://127.0.0.1:4312",
      database: { runId: run.ownership.runId, workerId: run.ownership.workerId, port: "4313" },
    })
  );

  await cleanupOwnedRun({
    manifestPath: run.manifestPath,
    postgresBin: path.join(os.tmpdir(), "postgres-bin"),
    projectRoot: process.cwd(),
    runPgCtl: async (_bin, args) => {
      calls.push(args);
      if (args[0] === "status") {
        statusCalls += 1;
        return { status: statusCalls === 1 ? 0 : 3, stderr: "pg_ctl: no server running" };
      }
      return { status: 0, stderr: "" };
    },
    isEndpointInUse: async (origin) => {
      endpointChecks.push(origin);
      return false;
    },
  });

  assert.equal(calls.length, 3);
  assert.deepEqual(calls[1], ["-D", resolvedDataDirectory, "-m", "fast", "-w", "stop"]);
  assert.deepEqual(endpointChecks, [
    "http://127.0.0.1:4311",
    "http://127.0.0.1:4312",
    "http://127.0.0.1:4313",
  ]);
  await assert.rejects(readFile(run.manifestPath));
});

test("refuses an ownership marker whose database path escapes the run directory", async (t) => {
  const run = await createOwnedRun();
  t.after(() => rm(run.root, { recursive: true, force: true }));
  await writeFile(
    run.manifestPath,
    JSON.stringify({ ...run.ownership, dataDirectory: path.join(run.root, "..", "unowned") })
  );
  let pgCtlCalled = false;

  await assert.rejects(
    cleanupOwnedRun({
      manifestPath: run.manifestPath,
      postgresBin: path.join(os.tmpdir(), "postgres-bin"),
      projectRoot: process.cwd(),
      runPgCtl: async () => {
        pgCtlCalled = true;
        return { status: 3, stderr: "pg_ctl: no server running" };
      },
      isEndpointInUse: async () => false,
    }),
    /ownership marker/
  );
  assert.equal(pgCtlCalled, false);
  assert.equal(await readFile(run.manifestPath, "utf8").then(Boolean), true);
});

test("rejects a linked data directory before PostgreSQL control", async (t) => {
  const run = await createOwnedRun();
  const external = await mkdtemp(path.join(os.tmpdir(), "farabak-unrelated-"));
  t.after(() => rm(run.root, { recursive: true, force: true }));
  t.after(() => rm(external, { recursive: true, force: true }));
  await rmdir(run.dataDirectory);
  await symlink(external, run.dataDirectory, process.platform === "win32" ? "junction" : "dir");
  await writeFile(path.join(external, "keep.txt"), "untouched");
  const calls = [];

  await assert.rejects(
    cleanupOwnedRun({
      manifestPath: run.manifestPath,
      postgresBin: path.join(os.tmpdir(), "postgres-bin"),
      runPgCtl: async (_bin, args) => {
        calls.push(args);
        return { status: 3, stderr: "pg_ctl: no server running" };
      },
    }),
    /owned database path/
  );
  assert.deepEqual(calls, []);
  assert.equal(await readFile(path.join(external, "keep.txt"), "utf8"), "untouched");
  assert.equal(JSON.parse(await readFile(run.manifestPath, "utf8")).runId, run.ownership.runId);
});

test("refuses cleanup when an app or storage endpoint is still accepting connections", async (t) => {
  const run = await createOwnedRun();
  t.after(() => rm(run.root, { recursive: true, force: true }));
  await writeFile(
    path.join(run.root, "browser-manifest.json"),
    JSON.stringify({
      appOrigin: "http://127.0.0.1:4311",
      storageOrigin: "http://127.0.0.1:4312",
      database: { runId: run.ownership.runId, workerId: run.ownership.workerId, port: "4313" },
    })
  );
  let pgCtlCalled = false;

  await assert.rejects(
    cleanupOwnedRun({
      manifestPath: run.manifestPath,
      postgresBin: path.join(os.tmpdir(), "postgres-bin"),
      projectRoot: process.cwd(),
      runPgCtl: async () => {
        pgCtlCalled = true;
        return { status: 3, stderr: "pg_ctl: no server running" };
      },
      isEndpointInUse: async (origin) => origin.endsWith(":4312"),
    }),
    /still accepting connections/
  );
  assert.equal(pgCtlCalled, false);
  assert.equal(await readFile(run.manifestPath, "utf8").then(Boolean), true);
});

test("cleans a Next output only when its run and worker match and its app is stopped", async (t) => {
  const run = await createOwnedRun();
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), "farabak-admin-project-"));
  t.after(() => rm(run.root, { recursive: true, force: true }));
  t.after(() => rm(projectRoot, { recursive: true, force: true }));
  const outputName = ".next-admin-e2e-Ab12Cd";
  const resolvedProjectRoot = await realpath(projectRoot);
  await mkdir(path.join(projectRoot, outputName));
  await writeFile(
    path.join(run.root, "next-output-manifest.json"),
    JSON.stringify({ runId: run.ownership.runId, workerId: run.ownership.workerId, outputName })
  );
  await writeFile(
    path.join(run.root, "browser-manifest.json"),
    JSON.stringify({
      appOrigin: "http://127.0.0.1:4311",
      storageOrigin: "http://127.0.0.1:4312",
      database: { runId: run.ownership.runId, workerId: run.ownership.workerId, port: "4313" },
    })
  );
  const outputCalls = [];

  await cleanupOwnedRun({
    manifestPath: run.manifestPath,
    postgresBin: path.join(os.tmpdir(), "postgres-bin"),
    projectRoot,
    runPgCtl: async () => ({ status: 3, stderr: "pg_ctl: no server running" }),
    isEndpointInUse: async () => false,
    removeNextOutput: async (options) => outputCalls.push(options),
  });

  assert.equal(outputCalls.length, 1);
  assert.equal(outputCalls[0].outputDir, path.join(resolvedProjectRoot, outputName));
});
