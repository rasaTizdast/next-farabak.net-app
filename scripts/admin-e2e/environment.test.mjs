import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTestEnvironment, readDotenvContents } from "./environment.mjs";

const p = {
  runId: "run123",
  workerId: "worker1",
  appOrigin: "http://127.0.0.1:3100",
  databaseUrl: "postgresql://test:test@127.0.0.1:5432/farabak_app_test_admin_run123_worker1",
  storageOrigin: "http://127.0.0.1:9000",
  currencyUrl: "http://127.0.0.1:9090/rate",
  bucket: "farabak-admin-test-run123-worker1",
  nextDistDir: ".next-admin-e2e-Ab12Cd",
  mailHost: "127.0.0.1",
  mailPort: "1025",
  storageAccessKey: "test-access",
  storageSecretKey: "test-storage-secret",
  mailUser: "test-mail",
  mailPassword: "test-mail-password",
  mailFrom: "test@example.invalid",
  jwtSecret: "fresh-test-secret",
  refreshSecret: "fresh-refresh-secret",
};

test("masks dotenv keys and inherited credentials before applying test settings", () => {
  const env = buildTestEnvironment({
    parent: {
      PATH: "system-path",
      LIARA_SECRET_KEY: "real",
      RANDOM_SECRET: "real",
      CYPRESS_PASSWORD: "real",
    },
    dotenvContents: ['DATABASE_URL=real\nexport HIDDEN_API_KEY="real"\nNEXT_PUBLIC_UNSAFE=real\n'],
    provisioned: p,
  });
  assert.equal(env.PATH, "system-path");
  assert.equal(env.HIDDEN_API_KEY, "");
  assert.equal(env.NEXT_PUBLIC_UNSAFE, "");
  assert.equal(env.DATABASE_URL, p.databaseUrl);
  assert.equal(env.LIARA_SECRET_KEY, p.storageSecretKey);
  assert.equal(env.ADMIN_E2E_S3_PATH_STYLE, "1");
  assert.equal(env.ADMIN_E2E_STATIC_CATALOG_PARAMS, "1");
  assert.equal(env.ADMIN_E2E_DISABLE_SMTP_FALLBACK, "1");
  assert.equal(env.RANDOM_SECRET, undefined);
  assert.equal(env.CYPRESS_PASSWORD, undefined);
  assert.equal(env.AWS_REGION, "us-east-1");
  assert.equal(env.AWS_DEFAULT_REGION, "us-east-1");
  assert.equal(env.AWS_EC2_METADATA_DISABLED, "true");
});

test("rejects unsafe provisioned endpoints", () => {
  assert.throws(() =>
    buildTestEnvironment({
      parent: {},
      dotenvContents: [],
      provisioned: { ...p, storageOrigin: "https://example.com" },
    })
  );
});
import { mkdtemp, writeFile, unlink, rmdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

test("Next dotenv loading cannot replace masked values or explicit test settings", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "farabak-env-fixture-"));
  const envPath = path.join(directory, ".env");
  const contents = "DATABASE_URL=unsafe_fixture\nPRIVATE_FIXTURE=unsafe_fixture\n";
  const require = createRequire(import.meta.url);
  const nextRequire = createRequire(require.resolve("next/package.json"));
  const nextEnv = nextRequire.resolve("@next/env");
  try {
    await writeFile(envPath, contents);
    const found = await readDotenvContents(directory);
    assert.deepEqual(found, [contents]);
    const env = buildTestEnvironment({
      parent: process.env,
      dotenvContents: found,
      provisioned: p,
    });
    const child = spawnSync(
      process.execPath,
      [
        "-e",
        "const {loadEnvConfig}=require(process.argv[1]);loadEnvConfig(process.argv[2],true);process.stdout.write(JSON.stringify({db:process.env.DATABASE_URL,masked:process.env.PRIVATE_FIXTURE}))",
        nextEnv,
        directory,
      ],
      { env, encoding: "utf8" }
    );
    assert.equal(child.status, 0, child.stderr);
    assert.deepEqual(JSON.parse(child.stdout), { db: p.databaseUrl, masked: "" });
  } finally {
    await unlink(envPath);
    await rmdir(directory);
  }
});
