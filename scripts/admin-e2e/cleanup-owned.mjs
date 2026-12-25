import { spawnSync } from "node:child_process";
import {
  access,
  lstat,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { removeOwnedNextOutput } from "./next-output-cleanup.mjs";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const outputNamePattern = /^\.next-admin-e2e-[A-Za-z0-9]{6}$/;
const workerPattern = /^[a-z0-9]{1,12}$/;
const runPattern = /^[a-f0-9]{24}$/;

function runPgCtl(postgresBin, args) {
  const executable = path.join(postgresBin, process.platform === "win32" ? "pg_ctl.exe" : "pg_ctl");
  const result = spawnSync(executable, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    timeout: 60000,
  });
  return {
    status: result.status,
    error: result.error,
    stderr: result.stderr ?? "",
    stdout: result.stdout ?? "",
  };
}

function validateOrigin(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`The ${name} in the run manifest is invalid`);
  }
  if (
    url.protocol !== "http:" ||
    url.hostname !== "127.0.0.1" ||
    !url.port ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(`The ${name} in the run manifest is not a literal loopback origin`);
  }
  return url.origin;
}

function isEndpointInUse(origin) {
  const url = new URL(origin);
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: Number(url.port) });
    const finish = (inUse) => {
      socket.destroy();
      resolve(inUse);
    };
    socket.setTimeout(500);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

async function readOptionalJson(filePath) {
  try {
    const info = await lstat(filePath);
    if (!info.isFile() || info.isSymbolicLink())
      throw new Error("A run ownership manifest is not a regular file");
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return undefined;
    throw error;
  }
}

async function inspectOwnedRun(manifestPath) {
  if (typeof manifestPath !== "string" || !path.isAbsolute(manifestPath))
    throw new Error("--manifest must be an absolute path to admin-e2e-owner.json");
  const resolvedManifest = await realpath(manifestPath);
  if (path.basename(resolvedManifest) !== "admin-e2e-owner.json")
    throw new Error("Refusing cleanup without the exact owner manifest");
  const root = path.dirname(resolvedManifest);
  const [resolvedTemp, resolvedRoot, marker] = await Promise.all([
    realpath(os.tmpdir()),
    realpath(root),
    readOptionalJson(resolvedManifest),
  ]);
  if (
    path.dirname(resolvedRoot) !== resolvedTemp ||
    !/^farabak-admin-owned-[A-Za-z0-9]+$/.test(path.basename(resolvedRoot))
  ) {
    throw new Error("The owner manifest is outside a guarded temporary run directory");
  }
  if (
    !marker ||
    !runPattern.test(marker.runId ?? "") ||
    !workerPattern.test(marker.workerId ?? "") ||
    typeof marker.dataDirectory !== "string" ||
    !path.isAbsolute(marker.dataDirectory)
  ) {
    throw new Error("The run ownership marker is invalid");
  }
  const expectedDataDirectory = path.join(resolvedRoot, "data");
  const normalize = (value) => (process.platform === "win32" ? value.toLowerCase() : value);
  const dataInfo = await lstat(expectedDataDirectory);
  if (!dataInfo.isDirectory() || dataInfo.isSymbolicLink())
    throw new Error("The owned database path is not a regular directory");
  let resolvedDataDirectory;
  try {
    resolvedDataDirectory = await realpath(marker.dataDirectory);
  } catch (error) {
    throw new Error("The database path in the ownership marker could not be verified", {
      cause: error,
    });
  }
  if (normalize(resolvedDataDirectory) !== normalize(expectedDataDirectory))
    throw new Error("The database path in the ownership marker does not match the run directory");

  return {
    root: resolvedRoot,
    dataDirectory: expectedDataDirectory,
    runId: marker.runId,
    workerId: marker.workerId,
  };
}

async function stopOwnedPostgres({ postgresBin, dataDirectory, runPgCtl: run }) {
  const check = () => run(postgresBin, ["status", "-D", dataDirectory]);
  const status = await check();
  if (status.error)
    throw new Error("Could not check the owned PostgreSQL process", { cause: status.error });
  if (status.status === 0) {
    const stopped = await run(postgresBin, ["-D", dataDirectory, "-m", "fast", "-w", "stop"]);
    if (stopped.error || stopped.status !== 0)
      throw new Error("Could not stop the owned PostgreSQL process", { cause: stopped.error });
    const afterStop = await check();
    if (afterStop.error || afterStop.status === 0)
      throw new Error("The owned PostgreSQL process is still running", { cause: afterStop.error });
    if (!/no server running/i.test(afterStop.stderr + afterStop.stdout))
      throw new Error("PostgreSQL did not confirm that the owned server stopped");
    return;
  }
  if (!/no server running/i.test(status.stderr + status.stdout))
    throw new Error("PostgreSQL could not confirm the owned server is stopped");
}

async function assertEndpointsStopped(browserManifest, ownership, isInUse) {
  if (!browserManifest) return;
  const database = browserManifest.database;
  if (
    database?.runId !== ownership.runId ||
    database?.workerId !== ownership.workerId ||
    !/^[1-9]\d{0,4}$/.test(database?.port ?? "") ||
    Number(database.port) > 65535
  ) {
    throw new Error("The browser manifest does not match the run ownership marker");
  }
  const origins = [
    validateOrigin(browserManifest.appOrigin, "app origin"),
    validateOrigin(browserManifest.storageOrigin, "storage origin"),
  ];
  for (const origin of origins) {
    if (await isInUse(origin))
      throw new Error("A service from this run is still accepting connections");
  }
}

function validateServiceManifest(serviceManifest, ownership) {
  if (
    serviceManifest?.runId !== ownership.runId ||
    serviceManifest?.workerId !== ownership.workerId
  ) {
    throw new Error("The service manifest does not match the run ownership marker");
  }
  const appOrigin = validateOrigin(serviceManifest.appOrigin, "app origin");
  const storageOrigin = validateOrigin(serviceManifest.storageOrigin, "storage origin");
  const databasePort = String(serviceManifest.databasePort ?? "");
  if (!/^[1-9]\d{0,4}$/.test(databasePort) || Number(databasePort) > 65535) {
    throw new Error("The database port in the service manifest is invalid");
  }
  return {
    appOrigin,
    storageOrigin,
    databaseOrigin: `http://127.0.0.1:${databasePort}`,
  };
}

export async function assertServiceEndpointsStopped(
  serviceManifest,
  ownership,
  isInUse = isEndpointInUse,
  { includeDatabase = false } = {}
) {
  const services = validateServiceManifest(serviceManifest, ownership);
  const origins = includeDatabase
    ? [services.appOrigin, services.storageOrigin, services.databaseOrigin]
    : [services.appOrigin, services.storageOrigin];
  for (const origin of origins) {
    if (await isInUse(origin))
      throw new Error("A service from this run is still accepting connections");
  }
}

export async function createOwnedNextOutput({ projectRoot, db }) {
  validateServiceManifest(await readOptionalJson(path.join(db.root, "service-manifest.json")), db);
  const outputDir = await mkdtemp(path.join(projectRoot, ".next-admin-e2e-"));
  const outputManifestPath = path.join(db.root, "next-output-manifest.json");
  try {
    await writeFile(
      outputManifestPath + ".tmp",
      JSON.stringify({
        runId: db.runId,
        workerId: db.workerId,
        outputName: path.basename(outputDir),
      }),
      { flag: "wx", mode: 0o600 }
    );
    await rename(outputManifestPath + ".tmp", outputManifestPath);
  } catch (error) {
    await rmdir(outputDir);
    throw error;
  }
  return { outputDir, outputManifestPath };
}

async function cleanNextOutput({
  ownership,
  root,
  serviceManifest,
  browserManifest,
  projectRoot,
  removeNextOutput,
}) {
  const manifestPath = path.join(root, "next-output-manifest.json");
  const outputManifest = await readOptionalJson(manifestPath);
  if (!outputManifest) return;
  if (outputManifest.runId !== ownership.runId || outputManifest.workerId !== ownership.workerId)
    throw new Error("The Next output manifest does not match the run ownership marker");
  if (!outputNamePattern.test(outputManifest.outputName ?? ""))
    throw new Error("The Next output name in the run manifest is invalid");

  const resolvedProject = await realpath(projectRoot);
  const outputDir = path.join(resolvedProject, outputManifest.outputName);
  try {
    await access(outputDir);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    const tsconfig = await readFile(path.join(resolvedProject, "tsconfig.json"), "utf8");
    if (tsconfig.includes(outputManifest.outputName))
      throw new Error("A stale TypeScript reference remains for the missing Next output");
    return;
  }
  if (!serviceManifest?.appOrigin && !browserManifest?.appOrigin)
    throw new Error("Refusing to remove a Next output without a stopped-app manifest");
  await removeNextOutput({
    projectRoot: resolvedProject,
    outputDir,
    manifestPath,
    runId: ownership.runId,
    workerId: ownership.workerId,
  });
}

export async function cleanupOwnedRun({
  manifestPath,
  postgresBin,
  expectedOwnership,
  projectRoot: projectRootOption = projectRoot,
  runPgCtl: runPgCtlOption = runPgCtl,
  isEndpointInUse: isEndpointInUseOption = isEndpointInUse,
  removeNextOutput: removeNextOutputOption = removeOwnedNextOutput,
} = {}) {
  if (typeof postgresBin !== "string" || !path.isAbsolute(postgresBin))
    throw new Error("--postgres-bin must be an absolute path");
  const ownership = await inspectOwnedRun(manifestPath);
  if (
    expectedOwnership &&
    (ownership.runId !== expectedOwnership.runId ||
      ownership.workerId !== expectedOwnership.workerId ||
      ownership.dataDirectory !== (await realpath(expectedOwnership.dataDirectory)))
  )
    throw new Error("The ownership marker does not match the provisioned run");
  const browserManifest = await readOptionalJson(
    path.join(ownership.root, "browser-manifest.json")
  );
  const serviceManifest = await readOptionalJson(
    path.join(ownership.root, "service-manifest.json")
  );
  const outputManifest = await readOptionalJson(
    path.join(ownership.root, "next-output-manifest.json")
  );
  if (serviceManifest) {
    await assertServiceEndpointsStopped(serviceManifest, ownership, isEndpointInUseOption);
  } else if (browserManifest) {
    await assertEndpointsStopped(browserManifest, ownership, isEndpointInUseOption);
  } else if (outputManifest) {
    throw new Error("Refusing cleanup without a service ownership manifest");
  }

  await stopOwnedPostgres({
    postgresBin,
    dataDirectory: ownership.dataDirectory,
    runPgCtl: runPgCtlOption,
  });
  if (serviceManifest?.databasePort) {
    const { databaseOrigin } = validateServiceManifest(serviceManifest, ownership);
    if (await isEndpointInUseOption(databaseOrigin))
      throw new Error("The owned PostgreSQL port is still accepting connections");
  } else if (browserManifest?.database?.port) {
    if (await isEndpointInUseOption(`http://127.0.0.1:${browserManifest.database.port}`))
      throw new Error("The owned PostgreSQL port is still accepting connections");
  }
  await cleanNextOutput({
    ownership,
    root: ownership.root,
    serviceManifest,
    browserManifest,
    projectRoot: projectRootOption,
    removeNextOutput: removeNextOutputOption,
  });
  await rm(ownership.root, { recursive: true, force: false });
  return { runId: ownership.runId, workerId: ownership.workerId };
}

function parseArgs(args) {
  if (args[0] === "--") args = args.slice(1);
  const values = new Map();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!new Set(["--manifest", "--postgres-bin"]).has(key) || !value || value.startsWith("--"))
      throw new Error(
        "Usage: pnpm test:admin:e2e:cleanup -- --manifest <owner.json> --postgres-bin <bin>"
      );
    if (values.has(key)) throw new Error(`Duplicate cleanup option: ${key}`);
    values.set(key, value);
  }
  if (values.size !== 2)
    throw new Error(
      "Usage: pnpm test:admin:e2e:cleanup -- --manifest <owner.json> --postgres-bin <bin>"
    );
  return { manifestPath: values.get("--manifest"), postgresBin: values.get("--postgres-bin") };
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  try {
    const result = await cleanupOwnedRun(parseArgs(process.argv.slice(2)));
    process.stdout.write(`Removed guarded Admin E2E run ${result.workerId} (${result.runId})\n`);
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : "Owned run cleanup failed"}\n`
    );
    process.exitCode = 1;
  }
}
