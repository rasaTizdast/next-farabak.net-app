import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const systemKeys = [
  "PATH",
  "Path",
  "SystemRoot",
  "SYSTEMROOT",
  "ComSpec",
  "PATHEXT",
  "TEMP",
  "TMP",
  "WINDIR",
  "LOCALAPPDATA",
  "APPDATA",
];

function assertAbsoluteDirectory(value, optionName) {
  if (typeof value !== "string" || !path.isAbsolute(value))
    throw new Error(`${optionName} must be an absolute directory path`);
}

export function validateSpec(value) {
  const normalized = value?.replaceAll("\\", "/");
  const patterns = typeof normalized === "string" ? normalized.split(",") : [];
  if (
    patterns.length === 0 ||
    patterns.some((pattern) => {
      const segments = pattern.split("/");
      return (
        !pattern.startsWith("cypress/e2e/admin/") ||
        !pattern.endsWith(".cy.ts") ||
        segments.includes("..") ||
        !/^[A-Za-z0-9_./*?-]+$/.test(pattern)
      );
    })
  ) {
    throw new Error("Invalid admin spec; choose a spec under cypress/e2e/admin/");
  }
  return normalized;
}

export function parseRunnerArgs(args, env = process.env) {
  if (args[0] === "--") args = args.slice(1);
  const values = {
    postgresBin: env.ADMIN_E2E_POSTGRES_BIN,
    storageRoot: env.ADMIN_E2E_S3RVER_ROOT,
    worker: "http",
    browser: "electron",
    spec: "cypress/e2e/admin/**/*.cy.ts",
    artifactDir: undefined,
    apiOnly: false,
    help: false,
  };
  const options = new Map([
    ["--postgres-bin", "postgresBin"],
    ["--storage-root", "storageRoot"],
    ["--worker", "worker"],
    ["--browser", "browser"],
    ["--spec", "spec"],
    ["--artifact-dir", "artifactDir"],
  ]);
  const seen = new Set();
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === "--help" || argument === "-h") {
      if (args.length !== 1) throw new Error("Help cannot be combined with other options");
      return { help: true };
    }
    const key = options.get(argument);
    if (argument === "--api-only") {
      if (seen.has(argument)) throw new Error(`Duplicate admin E2E option: ${argument}`);
      seen.add(argument);
      values.apiOnly = true;
      continue;
    }
    if (!key) throw new Error(`Unknown admin E2E option: ${argument}`);
    if (seen.has(argument)) throw new Error(`Duplicate admin E2E option: ${argument}`);
    seen.add(argument);
    const value = args[++index];
    if (!value || value.startsWith("--")) throw new Error(`${argument} requires a value`);
    values[key] = value;
  }

  if (values.postgresBin) assertAbsoluteDirectory(values.postgresBin, "--postgres-bin");
  if (values.storageRoot) assertAbsoluteDirectory(values.storageRoot, "--storage-root");
  if (!/^[a-z0-9]{1,12}$/.test(values.worker)) throw new Error("Invalid worker identifier");
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(values.browser)) throw new Error("Invalid browser name");
  values.spec = validateSpec(values.spec);
  if (values.artifactDir) assertAbsoluteDirectory(values.artifactDir, "--artifact-dir");
  return values;
}

function systemEnvironment(parent) {
  const env = Object.create(null);
  for (const key of systemKeys) {
    if (typeof parent[key] === "string") env[key] = parent[key];
  }
  return env;
}

async function validateDependencies(options) {
  if (!options.postgresBin || !options.storageRoot) {
    throw new Error(
      "Supply --postgres-bin and --storage-root, or ADMIN_E2E_POSTGRES_BIN and ADMIN_E2E_S3RVER_ROOT"
    );
  }
  const executableSuffix = process.platform === "win32" ? ".exe" : "";
  for (const executable of ["initdb", "pg_ctl", "createdb", "psql"]) {
    await access(path.join(options.postgresBin, `${executable}${executableSuffix}`));
  }
  createRequire(path.join(options.storageRoot, "admin-e2e-probe.js")).resolve("s3rver");
}

function generatePrisma(parent) {
  const prismaCli = require.resolve("prisma/build/index.js");
  const env = {
    ...systemEnvironment(parent),
    DATABASE_URL: "postgresql://adminprobe@127.0.0.1:5432/generate_only",
    PRISMA_HIDE_UPDATE_MESSAGE: "1",
  };
  const result = spawnSync(process.execPath, [prismaCli, "generate"], {
    cwd: projectRoot,
    env,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Prisma client generation failed");
}

export function runIntegration(
  options,
  parent = process.env,
  { signals = process, spawnChild = spawn } = {}
) {
  const artifactDir =
    options.artifactDir ?? path.join(projectRoot, ".admin-e2e-artifacts", options.worker);
  const env = {
    ...systemEnvironment(parent),
    ADMIN_E2E_POSTGRES_BIN: options.postgresBin,
    ADMIN_E2E_S3RVER_ROOT: options.storageRoot,
    ADMIN_E2E_WORKER: options.worker,
    ADMIN_E2E_BROWSER: options.browser,
    ADMIN_E2E_SPEC: options.spec,
    ADMIN_E2E_ARTIFACT_DIR: artifactDir,
    ADMIN_E2E_RUN_BROWSER: options.apiOnly ? "0" : "1",
  };
  const child = spawnChild(
    process.execPath,
    [path.join(scriptDirectory, "http-access.integration.test.mjs")],
    {
      cwd: projectRoot,
      env,
      detached: true,
      stdio: ["ignore", "inherit", "inherit", "ipc"],
      windowsHide: true,
    }
  );
  let interrupted = 0;
  let teardown = "unverified";
  let ownerManifest;
  let forwardedSpecs = [];
  let retries = null;
  child.on("message", (message) => {
    if (message?.type === "ownership") ownerManifest = message.manifestPath;
    if (message?.type === "teardown" && message.result === "passed") teardown = "passed";
    if (message?.type === "cypress" && message.spec === options.spec && message.retries === 0) {
      forwardedSpecs = options.spec.split(",");
      retries = 0;
    }
  });
  const requestStop = (code) => {
    if (interrupted) return;
    interrupted = code;
    if (child.connected !== false) child.send({ type: "interrupt" }, () => {});
  };
  const onInterrupt = () => requestStop(130);
  const onTerminate = () => requestStop(143);
  signals.on("SIGINT", onInterrupt);
  signals.on("SIGTERM", onTerminate);

  const closed = new Promise((resolve, reject) => {
    const release = () => {
      signals.removeListener("SIGINT", onInterrupt);
      signals.removeListener("SIGTERM", onTerminate);
    };
    child.once("error", (error) => {
      release();
      reject(error);
    });
    child.once("close", (code) => {
      release();
      resolve(interrupted || (code ?? 1));
    });
  });
  return closed.then(async (code) => {
    if (options.artifactDir) {
      const outcome = interrupted
        ? "interrupted"
        : code === 0 && teardown === "passed"
          ? "passed"
          : "failed";
      const record = {
        worker: options.worker,
        forwardedSpecs,
        retries,
        outcome,
        teardown,
        exitCode: code,
      };
      await mkdir(artifactDir, { recursive: true });
      await writeFile(
        path.join(artifactDir, `admin-e2e-run-${randomUUID()}.json`),
        JSON.stringify(record, null, 2) + "\n",
        { flag: "wx", mode: 0o600 }
      );
    }
    if (teardown !== "passed") {
      const recovery = ownerManifest ? `; inspect ${ownerManifest}` : "";
      throw new Error(`Admin E2E worker exited without confirmed teardown${recovery}`);
    }
    return code;
  });
}

function printHelp() {
  process.stdout.write(
    [
      "Usage: pnpm test:admin:e2e -- [options]",
      "",
      "  --postgres-bin <absolute path>  PostgreSQL bin directory (or ADMIN_E2E_POSTGRES_BIN)",
      "  --storage-root <absolute path>  Directory containing the local s3rver package (or ADMIN_E2E_S3RVER_ROOT)",
      "  --worker <lowercase-id>         Isolated worker suffix (default: http)",
      "  --browser <name>                Cypress browser (default: electron)",
      "  --spec <admin-spec-or-globs>    Ordered comma-separated specs under cypress/e2e/admin/",
      "  --artifact-dir <absolute path>  Preserve Cypress output and a sanitized run record",
      "  --api-only                      Run HTTP and database route checks without Cypress",
      "  --help                          Show this help",
    ].join("\n") + "\n"
  );
}

export async function main(args = process.argv.slice(2), parent = process.env) {
  const options = parseRunnerArgs(args, parent);
  if (options.help) {
    printHelp();
    return 0;
  }
  await validateDependencies(options);
  generatePrisma(parent);
  return runIntegration(options, parent);
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  try {
    process.exitCode = await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "Admin E2E runner failed"}\n`);
    process.exitCode = 1;
  }
}
