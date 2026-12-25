import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

import AWS from "aws-sdk";
import { SignJWT, jwtVerify } from "jose";

import {
  assertServiceEndpointsStopped,
  cleanupOwnedRun,
  createOwnedNextOutput,
} from "./cleanup-owned.mjs";
import { extractCypressFailureDiagnostic } from "./diagnostics.mjs";
import { buildTestEnvironment, readDotenvContents } from "./environment.mjs";
import { removeOwnedNextOutput } from "./next-output-cleanup.mjs";
import { stopChildProcess } from "./process-cleanup.mjs";
import { provisionPostgres } from "./postgres-provision.mjs";
import { startCurrencyService, startMailSink } from "./services.mjs";
import { makeStorageCorsConfig } from "./storage-cors.mjs";
import { startStorageShim } from "./storage-shim.mjs";
import { openOwnedDatabase } from "./owned-db.mjs";
import { validateSpec } from "./run.mjs";

const exec = promisify(execFile);
const { S3 } = AWS;
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "../..");
async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
  return port;
}
async function ready(origin, child) {
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error("Next test process exited before readiness");
    try {
      const result = await fetch(`${origin}/api/auth/login`, {
        signal: AbortSignal.timeout(1000),
        redirect: "manual",
      });
      if (result.status === 405) return;
    } catch {
      /* Wait for the owned local process. */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Next test process did not become ready");
}
test(
  "real HTTP login uses freshly seeded roles and denies non-admin inventory",
  { timeout: 100 * 60 * 1000 },
  async () => {
    const binDirectory = process.env.ADMIN_E2E_POSTGRES_BIN;
    const storageRoot = process.env.ADMIN_E2E_S3RVER_ROOT;
    if (
      !binDirectory ||
      !storageRoot ||
      !path.isAbsolute(binDirectory) ||
      !path.isAbsolute(storageRoot)
    ) {
      throw new Error("Explicit PostgreSQL and local storage test binaries are required");
    }
    const S3rver = createRequire(path.join(storageRoot, "probe.js"))("s3rver");
    let db,
      accounts,
      currency,
      mail,
      storage,
      shim,
      storageClient,
      child,
      outputDir,
      manifestPath,
      serviceManifestPath,
      outputManifestPath;
    const failures = [];
    let integrationError;
    let trackedComments = [];
    let interrupted = false;
    const interrupt = () => {
      interrupted = true;
    };
    const onMessage = (message) => {
      if (message?.type === "interrupt") interrupt();
    };
    const checkInterrupted = () => {
      if (interrupted) throw new Error("Admin E2E run interrupted");
    };
    const notifyRunner = (message) => {
      if (process.connected) process.send(message, () => {});
    };
    process.on("message", onMessage);
    process.once("disconnect", interrupt);
    const cleanup = async (fn) => {
      try {
        await fn();
        return true;
      } catch (error) {
        failures.push(error);
        return false;
      }
    };
    try {
      const workerId = process.env.ADMIN_E2E_WORKER ?? "http";
      if (!/^[a-z0-9]{1,12}$/.test(workerId)) throw new Error("Invalid test worker identity");
      db = await provisionPostgres({ binDirectory, workerId });
      notifyRunner({ type: "ownership", manifestPath: path.join(db.root, "admin-e2e-owner.json") });
      checkInterrupted();
      const commentsDatabaseUrl = new URL(db.commentsDatabaseUrl);
      assert.equal(commentsDatabaseUrl.hostname, "127.0.0.1");
      assert.equal(commentsDatabaseUrl.port, String(db.port));
      assert.equal(commentsDatabaseUrl.username, "adminprobe");
      assert.equal(commentsDatabaseUrl.search, "");
      assert.equal(commentsDatabaseUrl.hash, "");
      assert.match(
        commentsDatabaseUrl.pathname,
        /^\/farabak_comments_test_[a-f0-9]{24}_[a-z0-9]{1,12}$/
      );
      assert.notEqual(commentsDatabaseUrl.pathname, new URL(db.databaseUrl).pathname);
      await db.bootstrap();
      checkInterrupted();
      accounts = await db.seedAccess();
      checkInterrupted();
      const port = await freePort();
      const appOrigin = `http://127.0.0.1:${port}`;
      const bucket = `farabak-admin-test-${db.runId}-${db.workerId}`;
      const storageDir = path.join(db.root, "storage");
      await mkdir(storageDir);
      storage = new S3rver({
        address: "127.0.0.1",
        port: 0,
        directory: storageDir,
        silent: true,
        resetOnClose: false,
        configureBuckets: [{ name: bucket, configs: [makeStorageCorsConfig(appOrigin)] }],
      });
      const address = await storage.run();
      if (address.address !== "127.0.0.1") throw new Error("Storage did not bind to loopback");
      shim = await startStorageShim({
        upstreamUrl: `http://127.0.0.1:${address.port}`,
        appOrigin,
        bucket,
      });
      const servicePath = path.join(db.root, "service-manifest.json");
      await writeFile(
        servicePath + ".tmp",
        JSON.stringify({
          runId: db.runId,
          workerId: db.workerId,
          appOrigin,
          storageOrigin: shim.origin,
          databasePort: db.port,
        }),
        { flag: "wx", mode: 0o600 }
      );
      await rename(servicePath + ".tmp", servicePath);
      serviceManifestPath = servicePath;
      ({ outputDir, outputManifestPath } = await createOwnedNextOutput({ projectRoot: root, db }));
      storageClient = new S3({
        endpoint: shim.origin,
        s3ForcePathStyle: true,
        accessKeyId: "S3RVER",
        secretAccessKey: "S3RVER",
        maxRetries: 0,
      });
      currency = await startCurrencyService({ rate: 123456 });
      const mailPassword = randomBytes(18).toString("hex");
      mail = await startMailSink({ user: "test-mail", password: mailPassword });
      const jwtSecret = randomBytes(32).toString("hex");
      const refreshSecret = randomBytes(32).toString("hex");
      const env = buildTestEnvironment({
        parent: process.env,
        dotenvContents: await readDotenvContents(root),
        provisioned: {
          ...db,
          appOrigin,
          storageOrigin: shim.origin,
          currencyUrl: currency.url,
          bucket,
          nextDistDir: path.basename(outputDir),
          mailHost: mail.host,
          mailPort: String(mail.port),
          storageAccessKey: "S3RVER",
          storageSecretKey: "S3RVER",
          mailUser: "test-mail",
          mailPassword,
          mailFrom: "test@example.invalid",
          jwtSecret,
          refreshSecret,
        },
      });
      checkInterrupted();
      child = spawn(
        process.execPath,
        [
          require.resolve("next/dist/bin/next"),
          "dev",
          "--hostname",
          "127.0.0.1",
          "--port",
          String(port),
        ],
        {
          cwd: root,
          env,
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
        }
      );
      // Keep the child pipes drained so Next dev cannot block on verbose output.
      child.stdout?.resume();
      child.stderr?.resume();
      child.on("error", () => {});
      await ready(appOrigin, child);
      checkInterrupted();
      const anonymous = await fetch(`${appOrigin}/api/admin/warehouses`, { redirect: "manual" });
      assert.equal(anonymous.status, 401);
      const invalid = await fetch(`${appOrigin}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: accounts.admin.username, password: "invalid" }),
      });
      assert.equal(invalid.status, 401);
      for (const [key, role] of [
        ["admin", "Admin"],
        ["admin2", "Admin"],
        ["branchA", "Branch"],
        ["branchB", "Branch"],
        ["branchless", "Branch"],
        ["multiBranch", "Branch"],
        ["public", "Public"],
      ]) {
        const login = await fetch(`${appOrigin}/api/auth/login`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            username: accounts[key].username,
            password: accounts[key].password,
          }),
        });
        assert.equal(login.status, 200);
        const cookies = login.headers.getSetCookie();
        const tokenCookie = cookies.find((value) => value.startsWith("accessToken="));
        const refreshCookie = cookies.find((value) => value.startsWith("refreshToken="));
        assert.ok(tokenCookie && /httponly/i.test(tokenCookie));
        assert.ok(refreshCookie && /httponly/i.test(refreshCookie));
        const token = tokenCookie.split(";")[0].slice("accessToken=".length);
        const { payload } = await jwtVerify(token, new TextEncoder().encode(jwtSecret));
        assert.equal(payload.role, role);
        assert.equal(payload.userId, accounts[key].userId);
        const inventory = await fetch(`${appOrigin}/api/admin/warehouses`, {
          headers: { cookie: `accessToken=${token}` },
          redirect: "manual",
        });
        assert.equal(inventory.status, role === "Admin" ? 200 : 403);
        const refresh = await fetch(`${appOrigin}/api/auth/refresh-token`, {
          method: "POST",
          headers: { cookie: refreshCookie.split(";")[0] },
        });
        assert.equal(refresh.status, 200);
        const refreshed = refresh.headers
          .getSetCookie()
          .find((value) => value.startsWith("accessToken="));
        assert.ok(refreshed && /httponly/i.test(refreshed));
        const refreshedToken = refreshed.split(";")[0].slice("accessToken=".length);
        const verified = await jwtVerify(refreshedToken, new TextEncoder().encode(jwtSecret));
        assert.equal(verified.payload.userId, accounts[key].userId);
        assert.equal(verified.payload.role, role);
        const afterRefresh = await fetch(`${appOrigin}/api/admin/warehouses`, {
          headers: { cookie: `accessToken=${refreshedToken}` },
          redirect: "manual",
        });
        assert.equal(afterRefresh.status, role === "Admin" ? 200 : 403);
      }

      const expiredRefreshToken = await new SignJWT({
        userId: accounts.branchA.userId,
        username: accounts.branchA.username,
        role: "Branch",
      })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
        .sign(new TextEncoder().encode(refreshSecret));
      const expiredRefreshResponse = await fetch(`${appOrigin}/api/auth/refresh-token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken: expiredRefreshToken }),
      });
      assert.equal(expiredRefreshResponse.status, 401);

      const resetEmail = "qa-reset-expiry@example.invalid";
      const resetCode = "384721";
      const validResetToken = await new SignJWT({ email: resetEmail, code: resetCode })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("2m")
        .sign(new TextEncoder().encode(jwtSecret));
      const tamperedPayload = validResetToken
        .split(".")
        .map((part, index) =>
          index === 1 ? `${part[0] === "a" ? "b" : "a"}${part.slice(1)}` : part
        )
        .join(".");
      const verifiedReset = await fetch(`${appOrigin}/api/auth/verify-reset-code`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `passwordResetToken=${validResetToken}`,
        },
        body: JSON.stringify({ email: resetEmail, code: resetCode }),
      });
      assert.equal(verifiedReset.status, 200);
      const bodyOnlyResetToken = await fetch(`${appOrigin}/api/auth/verify-reset-code`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: resetEmail, code: resetCode, resetToken: validResetToken }),
      });
      assert.equal(bodyOnlyResetToken.status, 400);
      const bodyOnlyPasswordResetToken = await fetch(`${appOrigin}/api/auth/reset-password`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: resetEmail,
          code: resetCode,
          newPassword: randomBytes(18).toString("hex"),
          resetToken: validResetToken,
        }),
      });
      assert.equal(bodyOnlyPasswordResetToken.status, 400);
      const tamperedReset = await fetch(`${appOrigin}/api/auth/verify-reset-code`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `passwordResetToken=${tamperedPayload}`,
        },
        body: JSON.stringify({ email: resetEmail, code: resetCode }),
      });
      assert.equal(tamperedReset.status, 400);
      const expiredResetToken = await new SignJWT({ email: resetEmail, code: resetCode })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
        .sign(new TextEncoder().encode(jwtSecret));
      const expiredReset = await fetch(`${appOrigin}/api/auth/verify-reset-code`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `passwordResetToken=${expiredResetToken}`,
        },
        body: JSON.stringify({ email: resetEmail, code: resetCode }),
      });
      assert.equal(expiredReset.status, 400);
      const expiredPasswordReset = await fetch(`${appOrigin}/api/auth/reset-password`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `passwordResetToken=${expiredResetToken}`,
        },
        body: JSON.stringify({
          email: resetEmail,
          code: resetCode,
          newPassword: randomBytes(18).toString("hex"),
        }),
      });
      assert.equal(expiredPasswordReset.status, 400);

      const mailBaseline = mail.messages().length;
      const anonymousMail = await fetch(`${appOrigin}/api/send-email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: "attacker@example.invalid",
          subject: "unauthorized",
          text: "must not be sent",
        }),
      });
      assert.equal(anonymousMail.status, 401);

      const branchLogin = await fetch(`${appOrigin}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: accounts.branchA.username,
          password: accounts.branchA.password,
        }),
      });
      assert.equal(branchLogin.status, 200);
      const branchAccess = branchLogin.headers
        .getSetCookie()
        .find((value) => value.startsWith("accessToken="))
        .split(";")[0];
      const branchMail = await fetch(`${appOrigin}/api/send-email`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: branchAccess },
        body: JSON.stringify({
          to: "attacker@example.invalid",
          subject: "unauthorized",
          text: "must not be sent",
        }),
      });
      assert.equal(branchMail.status, 403);

      const anonymousTestMail = await fetch(`${appOrigin}/api/test-email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "attacker-test@example.invalid" }),
      });
      assert.equal(anonymousTestMail.status, 401);
      const branchTestMail = await fetch(`${appOrigin}/api/test-email`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: branchAccess },
        body: JSON.stringify({ email: "attacker-test@example.invalid" }),
      });
      assert.equal(branchTestMail.status, 403);
      assert.equal(mail.messages().length, mailBaseline);

      const adminLogin = await fetch(`${appOrigin}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: accounts.admin.username,
          password: accounts.admin.password,
        }),
      });
      assert.equal(adminLogin.status, 200);
      const adminAccess = adminLogin.headers
        .getSetCookie()
        .find((value) => value.startsWith("accessToken="))
        .split(";")[0];
      const catalogTemplateProbe = `qa-${db.runId}`;
      const catalogAccessCases = [
        ["/api/specTemplates", "GET", undefined, 200],
        ["/api/specTemplates/2147483647", "GET", undefined, 404],
        ["/api/products/grades?productId=1", "GET", undefined, 200],
        [
          "/api/specTemplates",
          "POST",
          { Name: catalogTemplateProbe, Items: [{ Title: "must not persist" }] },
        ],
        ["/api/specTemplates/2147483647", "PUT", { Name: catalogTemplateProbe, Items: [] }],
        ["/api/specTemplates/2147483647", "DELETE"],
        ["/api/products/grades", "POST", { productId: 1, grade: "QA", price: 1 }],
        ["/api/products/grades/1", "PUT", { grade: "QA", price: 1 }],
        ["/api/products/grades/1", "DELETE"],
        ["/api/products/grades/grade/2147483647", "PUT", { grade: "QA", price: 1 }],
        ["/api/products/grades/grade/2147483647", "DELETE"],
        ["/api/members/32767", "DELETE", undefined, 404],
        ["/api/projects/2147483647", "DELETE", undefined, 404],
      ];
      for (const [apiPath, method, body, adminStatus] of catalogAccessCases) {
        const requestOptions = {
          method,
          headers: { "content-type": "application/json" },
          ...(body ? { body: JSON.stringify(body) } : {}),
        };
        const anonymousCatalog = await fetch(`${appOrigin}${apiPath}`, requestOptions);
        assert.equal(anonymousCatalog.status, 401, `anonymous ${method} ${apiPath}`);
        const branchCatalog = await fetch(`${appOrigin}${apiPath}`, {
          ...requestOptions,
          headers: { ...requestOptions.headers, cookie: branchAccess },
        });
        assert.equal(branchCatalog.status, 403, `Branch ${method} ${apiPath}`);
        if (adminStatus !== undefined) {
          const adminCatalog = await fetch(`${appOrigin}${apiPath}`, {
            ...requestOptions,
            headers: { ...requestOptions.headers, cookie: adminAccess },
          });
          assert.equal(adminCatalog.status, adminStatus, `Admin ${method} ${apiPath}`);
        }
      }
      const catalogTemplatesAfterDeniedWrites = await fetch(`${appOrigin}/api/specTemplates`, {
        headers: { cookie: adminAccess },
      });
      assert.equal(catalogTemplatesAfterDeniedWrites.status, 200);
      const catalogTemplates = await catalogTemplatesAfterDeniedWrites.json();
      assert.equal(
        catalogTemplates.some(({ Name }) => Name === catalogTemplateProbe),
        false
      );

      const adminMail = await fetch(`${appOrigin}/api/send-email`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminAccess },
        body: JSON.stringify({
          to: "qa-admin-mail@example.invalid",
          subject: "owned test",
          text: "Admin mail path",
        }),
      });
      assert.equal(adminMail.status, 200);

      const adminTestMail = await fetch(`${appOrigin}/api/test-email`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminAccess },
        body: JSON.stringify({ email: "qa-admin-test-email@example.invalid" }),
      });
      assert.equal(adminTestMail.status, 200);
      assert.deepEqual(await adminTestMail.json(), {
        message: "ایمیل تست با موفقیت ارسال شد",
        emailSent: true,
      });

      const resetMailAddress = "qa-forgot-password@example.invalid";
      const forgotPassword = await fetch(`${appOrigin}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: resetMailAddress }),
      });
      assert.equal(forgotPassword.status, 200);
      const forgotPasswordBody = await forgotPassword.json();
      assert.equal(forgotPasswordBody.emailSent, true);
      assert.equal(Object.hasOwn(forgotPasswordBody, "resetToken"), false);
      const resetCookie = forgotPassword.headers
        .getSetCookie()
        .find((value) => value.startsWith("passwordResetToken="));
      assert.ok(resetCookie, "forgot-password should set its HttpOnly reset cookie");
      assert.match(resetCookie, /; Path=\/api\/auth(?:;|$)/);
      assert.match(resetCookie, /; Max-Age=900(?:;|$)/);
      assert.match(resetCookie, /; HttpOnly(?:;|$)/);
      assert.match(resetCookie, /; SameSite=strict(?:;|$)/);
      const resetToken = resetCookie.split(";", 1)[0].slice("passwordResetToken=".length);
      const { payload: dispatchPayload } = await jwtVerify(
        resetToken,
        new TextEncoder().encode(jwtSecret)
      );
      assert.equal(dispatchPayload.email, resetMailAddress);
      assert.match(String(dispatchPayload.code), /^\d{6}$/);
      const messagesAfterReset = mail.messages();
      assert.deepEqual(
        messagesAfterReset.slice(mailBaseline).map((message) => message.recipients),
        [
          ["qa-admin-mail@example.invalid"],
          ["qa-admin-test-email@example.invalid"],
          [resetMailAddress],
        ]
      );
      assert.ok(messagesAfterReset.at(-1).data.includes(String(dispatchPayload.code)));

      const tokenRecipientMismatch = await fetch(`${appOrigin}/api/send-email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: "attacker@example.invalid",
          template: "reset-password",
          templateData: { code: dispatchPayload.code },
          resetToken,
        }),
      });
      assert.equal(tokenRecipientMismatch.status, 401);
      assert.equal(mail.messages().length, mailBaseline + 3);

      const vitestPackage = require.resolve("vitest/package.json");
      const vitestCli = path.join(path.dirname(vitestPackage), "vitest.mjs");
      const routeTestEnv = Object.assign(Object.create(null), env, {
        ADMIN_E2E_RUN_ID: db.runId,
        ADMIN_E2E_WORKER_ID: db.workerId,
        ADMIN_E2E_DATABASE_PORT: String(db.port),
        ADMIN_E2E_DATA_DIRECTORY: db.dataDirectory,
      });
      checkInterrupted();
      const routeTestResult = await exec(
        process.execPath,
        [vitestCli, "run", "--config", "scripts/admin-e2e/vitest.auth-db.config.ts"],
        {
          cwd: root,
          env: routeTestEnv,
          timeout: 300000,
          maxBuffer: 2 * 1024 * 1024,
          windowsHide: true,
        }
      );
      const routeTestSummary =
        routeTestResult.stdout.match(/Test Files\s+.*|Tests\s+.*(?=\n)/g) ?? [];
      console.log(`PostgreSQL route suite: ${routeTestSummary.join("; ") || "completed"}`);

      const commentsTestEnv = Object.assign(Object.create(null), env, {
        DATABASE_URL: db.databaseUrl,
        TEST_DATABASE_URL: db.commentsDatabaseUrl,
        PSQL_PATH: path.join(binDirectory, process.platform === "win32" ? "psql.exe" : "psql"),
      });
      checkInterrupted();
      const commentsTestResult = await exec(
        process.execPath,
        [vitestCli, "run", "src/lib/comments/schema.test.ts"],
        {
          cwd: root,
          env: commentsTestEnv,
          timeout: 180000,
          maxBuffer: 2 * 1024 * 1024,
          windowsHide: true,
        }
      );
      const commentsTestSummary =
        commentsTestResult.stdout.match(/Test Files\s+.*|Tests\s+.*(?=\n)/g) ?? [];
      console.log(`Comments PostgreSQL suite: ${commentsTestSummary.join("; ") || "completed"}`);

      checkInterrupted();
      if (process.env.ADMIN_E2E_RUN_BROWSER === "1") {
        manifestPath = path.join(db.root, "browser-manifest.json");
        await writeFile(
          manifestPath,
          JSON.stringify({
            appOrigin,
            storageOrigin: shim.origin,
            jwtSecret,
            database: {
              databaseUrl: db.databaseUrl,
              port: db.port,
              runId: db.runId,
              workerId: db.workerId,
              dataDirectory: db.dataDirectory,
            },
            accounts,
          }),
          { flag: "wx", mode: 0o600 }
        );
        const cypressBin = path.join(
          path.dirname(require.resolve("cypress/package.json")),
          "bin",
          "cypress"
        );
        const browser = process.env.ADMIN_E2E_BROWSER ?? "electron";
        const spec = process.env.ADMIN_E2E_SPEC ?? "cypress/e2e/admin/**/*.cy.ts";
        if (!/^[A-Za-z0-9_-]{1,32}$/.test(browser))
          throw new Error("Invalid isolated Cypress browser or spec");
        const normalizedSpec = validateSpec(spec);
        const browserEnv = Object.create(null);
        for (const key of [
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
        ]) {
          if (typeof process.env[key] === "string") browserEnv[key] = process.env[key];
        }
        browserEnv.ADMIN_E2E_MANIFEST = manifestPath;
        if (process.env.ADMIN_E2E_ARTIFACT_DIR)
          browserEnv.ADMIN_E2E_ARTIFACT_DIR = process.env.ADMIN_E2E_ARTIFACT_DIR;
        let result;
        try {
          const retries = 0;
          const pending = exec(
            process.execPath,
            [
              cypressBin,
              "run",
              "--config-file",
              "cypress/admin.config.ts",
              "--config",
              `baseUrl=${appOrigin},retries=${retries}`,
              "--browser",
              browser,
              "--spec",
              normalizedSpec,
              "--headless",
            ],
            {
              cwd: root,
              env: browserEnv,
              timeout: 90 * 60 * 1000,
              maxBuffer: 2 * 1024 * 1024,
              windowsHide: true,
            }
          );
          notifyRunner({ type: "cypress", spec: normalizedSpec, retries });
          result = await pending;
        } catch (error) {
          let diagnostic = String(error.stdout ?? "") + "\n" + String(error.stderr ?? "");
          for (const account of Object.values(accounts)) {
            diagnostic = diagnostic
              .replaceAll(account.username, "[redacted]")
              .replaceAll(account.password, "[redacted]");
          }
          diagnostic = diagnostic.replace(
            /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
            "[redacted-token]"
          );
          for (const secret of [
            db.databaseUrl,
            db.commentsDatabaseUrl,
            mailPassword,
            jwtSecret,
            refreshSecret,
          ]) {
            diagnostic = diagnostic.replaceAll(secret, "[redacted]");
          }
          diagnostic = diagnostic
            .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-database-url]")
            .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted-token]")
            .replace(/([?&]key=)[^&\s]+/gi, "$1[redacted-key]");
          throw new Error(
            `Isolated Cypress run failed (code=${error.code ?? "unknown"}, signal=${error.signal ?? "none"}, killed=${Boolean(error.killed)}):\n${extractCypressFailureDiagnostic(diagnostic)}`
          );
        }
        const summary = result.stdout.match(/\d+ passing|\d+ failing/g) ?? [];
        console.log(`Cypress results: ${summary.join(", ") || "completed"}`);
      }

      checkInterrupted();
      const rollbackAccount = accounts.branchA;
      const rollbackLogin = await fetch(`${appOrigin}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: rollbackAccount.username,
          password: rollbackAccount.password,
        }),
      });
      assert.equal(rollbackLogin.status, 200);
      const rollbackAccessCookie = rollbackLogin.headers
        .getSetCookie()
        .find((value) => value.startsWith("accessToken="));
      assert.ok(rollbackAccessCookie);
      const rollbackAccessToken = rollbackAccessCookie.split(";")[0];
      const psql = path.join(binDirectory, process.platform === "win32" ? "psql.exe" : "psql");
      const injectedFailure = `CREATE FUNCTION public.admin_e2e_reject_password_insert() RETURNS trigger LANGUAGE plpgsql AS $trigger$ BEGIN IF NEW."UserId" = ${rollbackAccount.userId} THEN RAISE EXCEPTION 'isolated password insert failure'; END IF; RETURN NEW; END $trigger$; CREATE TRIGGER admin_e2e_reject_password_insert BEFORE INSERT ON info."Password" FOR EACH ROW EXECUTE FUNCTION public.admin_e2e_reject_password_insert();`;
      await exec(
        psql,
        [
          "-X",
          "-v",
          "ON_ERROR_STOP=1",
          "-h",
          "127.0.0.1",
          "-p",
          String(db.port),
          "-U",
          "adminprobe",
          "-d",
          `farabak_app_test_admin_${db.runId}_${db.workerId}`,
          "-c",
          injectedFailure,
        ],
        { timeout: 60000, windowsHide: true }
      );
      const rejectedChange = await fetch(`${appOrigin}/api/auth/change-password`, {
        method: "PATCH",
        headers: {
          cookie: rollbackAccessToken,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          currentPassword: rollbackAccount.password,
          newPassword: randomBytes(18).toString("hex"),
        }),
      });
      assert.equal(rejectedChange.status, 500);
      const verificationClient = await openOwnedDatabase(db);
      try {
        const activePasswords = await verificationClient.password.findMany({
          where: { UserId: rollbackAccount.userId, Active: true },
          select: { PasswordId: true },
        });
        assert.deepEqual(
          activePasswords.map(({ PasswordId }) => PasswordId),
          [rollbackAccount.passwordId]
        );
      } finally {
        await verificationClient.$disconnect();
      }
      console.log("Database-triggered password rollback preserved the previous active password");

      const resetAccount = accounts.branchB;
      const resetDbEmail = `qa-reset-${db.runId}@example.invalid`;
      const resetDbCode = randomBytes(4).toString("hex");
      const resetFixtureClient = await openOwnedDatabase(db);
      try {
        await resetFixtureClient.client.update({
          where: { UserID: resetAccount.userId },
          data: { Email: resetDbEmail },
        });
      } finally {
        await resetFixtureClient.$disconnect();
      }
      const rejectDeactivation = `CREATE FUNCTION public.admin_e2e_reject_password_deactivation() RETURNS trigger LANGUAGE plpgsql AS $trigger$ BEGIN IF OLD."UserId" = ${resetAccount.userId} AND NEW."Active" = false THEN RAISE EXCEPTION 'isolated password deactivation failure'; END IF; RETURN NEW; END $trigger$; CREATE TRIGGER admin_e2e_reject_password_deactivation BEFORE UPDATE OF "Active" ON info."Password" FOR EACH ROW EXECUTE FUNCTION public.admin_e2e_reject_password_deactivation();`;
      await exec(
        psql,
        [
          "-X",
          "-v",
          "ON_ERROR_STOP=1",
          "-h",
          "127.0.0.1",
          "-p",
          String(db.port),
          "-U",
          "adminprobe",
          "-d",
          `farabak_app_test_admin_${db.runId}_${db.workerId}`,
          "-c",
          rejectDeactivation,
        ],
        { timeout: 60000, windowsHide: true }
      );
      const resetDbToken = await new SignJWT({ email: resetDbEmail, code: resetDbCode })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("2m")
        .sign(new TextEncoder().encode(jwtSecret));
      const failedPasswordReset = await fetch(`${appOrigin}/api/auth/reset-password`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `passwordResetToken=${resetDbToken}`,
        },
        body: JSON.stringify({
          email: resetDbEmail,
          code: resetDbCode,
          newPassword: randomBytes(18).toString("hex"),
        }),
      });
      assert.equal(failedPasswordReset.status, 500);
      const resetVerificationClient = await openOwnedDatabase(db);
      try {
        const passwordRows = await resetVerificationClient.password.findMany({
          where: { UserId: resetAccount.userId },
          select: { PasswordId: true, Active: true },
          orderBy: { PasswordId: "asc" },
        });
        resetAccount.passwordIds = passwordRows.map(({ PasswordId }) => PasswordId);
        if (manifestPath) {
          const browserManifest = JSON.parse(await readFile(manifestPath, "utf8"));
          browserManifest.accounts.branchB.passwordIds = resetAccount.passwordIds;
          await writeFile(manifestPath, JSON.stringify(browserManifest), { mode: 0o600 });
        }
        assert.deepEqual(passwordRows, [{ PasswordId: resetAccount.passwordId, Active: true }]);
      } finally {
        await resetVerificationClient.$disconnect();
      }
      console.log("Database-triggered reset rollback preserved the previous active password");

      const successfulResetAccount = accounts.public;
      const successfulResetEmail = `qa-${db.runId.slice(0, 8)}@e.invalid`;
      const successfulResetCode = randomBytes(4).toString("hex");
      const successfulResetFixtureClient = await openOwnedDatabase(db);
      try {
        await successfulResetFixtureClient.client.update({
          where: { UserID: successfulResetAccount.userId },
          data: { Email: successfulResetEmail },
        });
      } finally {
        await successfulResetFixtureClient.$disconnect();
      }
      const successfulResetToken = await new SignJWT({
        email: successfulResetEmail,
        code: successfulResetCode,
      })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("2m")
        .sign(new TextEncoder().encode(jwtSecret));
      const successfulReset = await fetch(`${appOrigin}/api/auth/reset-password`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `passwordResetToken=${successfulResetToken}`,
        },
        body: JSON.stringify({
          email: successfulResetEmail,
          code: successfulResetCode,
          newPassword: randomBytes(18).toString("hex"),
        }),
      });
      assert.equal(successfulReset.status, 200);
      const clearedResetCookie = successfulReset.headers
        .getSetCookie()
        .find((value) => value.startsWith("passwordResetToken="));
      assert.ok(clearedResetCookie, "successful password reset should clear its cookie");
      assert.match(clearedResetCookie, /; Path=\/api\/auth(?:;|$)/);
      assert.match(clearedResetCookie, /; Max-Age=0(?:;|$)/);
      assert.match(clearedResetCookie, /; HttpOnly(?:;|$)/);

      const successfulResetVerificationClient = await openOwnedDatabase(db);
      try {
        const passwordRows = await successfulResetVerificationClient.password.findMany({
          where: { UserId: successfulResetAccount.userId },
          select: { PasswordId: true, Active: true },
          orderBy: { PasswordId: "asc" },
        });
        successfulResetAccount.passwordIds = passwordRows.map(({ PasswordId }) => PasswordId);
        if (manifestPath) {
          const browserManifest = JSON.parse(await readFile(manifestPath, "utf8"));
          browserManifest.accounts.public.passwordIds = successfulResetAccount.passwordIds;
          await writeFile(manifestPath, JSON.stringify(browserManifest), { mode: 0o600 });
        }
        assert.equal(passwordRows.length, 2);
        assert.deepEqual(passwordRows[0], {
          PasswordId: successfulResetAccount.passwordId,
          Active: false,
        });
        assert.equal(passwordRows[1].Active, true);
      } finally {
        await successfulResetVerificationClient.$disconnect();
      }
      console.log("HTTP password reset changed the test account and cleared its reset cookie");
    } catch (error) {
      integrationError = error;
    } finally {
      const nextStopped = child ? await cleanup(() => stopChildProcess(child)) : true;
      if (manifestPath && accounts)
        await cleanup(async () => {
          const browserManifest = JSON.parse(await readFile(manifestPath, "utf8"));
          for (const [role, account] of Object.entries(accounts)) {
            const tracked = browserManifest.accounts?.[role]?.passwordIds;
            if (Array.isArray(tracked)) account.passwordIds = tracked;
          }
          trackedComments = browserManifest.testComments ?? [];
          await unlink(manifestPath);
        });
      if (storageClient && db)
        await cleanup(async () => {
          const bucket = `farabak-admin-test-${db.runId}-${db.workerId}`;
          const objects = await storageClient
            .listObjectsV2({ Bucket: bucket, MaxKeys: 1 })
            .promise();
          if (objects.KeyCount || objects.Contents?.length)
            throw new Error("Untracked test objects remain");
          await storageClient.deleteBucket({ Bucket: bucket }).promise();
        });
      const shimStopped = shim ? await cleanup(() => shim.close()) : true;
      const storageStopped = storage ? await cleanup(() => storage.close()) : true;
      const mailStopped = mail ? await cleanup(() => mail.close()) : true;
      const currencyStopped = currency ? await cleanup(() => currency.close()) : true;
      const localServicesStopped =
        nextStopped && shimStopped && storageStopped && mailStopped && currencyStopped;
      let runRemoved = false;
      if (db && !serviceManifestPath && localServicesStopped)
        runRemoved = await cleanup(() =>
          cleanupOwnedRun({
            manifestPath: path.join(db.root, "admin-e2e-owner.json"),
            postgresBin: binDirectory,
            expectedOwnership: db,
          })
        );
      let serviceEndpointsStopped = false;
      if (db && serviceManifestPath && localServicesStopped) {
        serviceEndpointsStopped = await cleanup(async () => {
          const serviceManifest = JSON.parse(await readFile(serviceManifestPath, "utf8"));
          await assertServiceEndpointsStopped(serviceManifest, {
            runId: db.runId,
            workerId: db.workerId,
          });
        });
      }
      if (db && accounts && serviceEndpointsStopped)
        await cleanup(() =>
          db.cleanupAccess(
            Object.fromEntries(
              Object.entries(accounts).map(([role, account]) => [role, account.passwordIds])
            ),
            trackedComments
          )
        );
      let databaseStopped = false;
      if (db && serviceEndpointsStopped) databaseStopped = await cleanup(() => db.stop());
      let allEndpointsStopped = false;
      if (db && serviceEndpointsStopped && databaseStopped) {
        allEndpointsStopped = await cleanup(async () => {
          const serviceManifest = JSON.parse(await readFile(serviceManifestPath, "utf8"));
          await assertServiceEndpointsStopped(
            serviceManifest,
            { runId: db.runId, workerId: db.workerId },
            undefined,
            { includeDatabase: true }
          );
        });
      }
      let outputRemoved = !outputDir;
      if (db && outputDir && allEndpointsStopped) {
        outputRemoved = await cleanup(() =>
          removeOwnedNextOutput({
            projectRoot: root,
            outputDir,
            manifestPath: outputManifestPath,
            runId: db.runId,
            workerId: db.workerId,
          })
        );
      }
      if (db && outputRemoved && allEndpointsStopped) runRemoved = await cleanup(() => db.remove());
      notifyRunner({
        type: "teardown",
        result: runRemoved && !failures.length ? "passed" : "unverified",
      });
      process.off("message", onMessage);
      process.off("disconnect", interrupt);
      if (failures.length) {
        if (integrationError) failures.unshift(integrationError);
        throw new AggregateError(
          failures,
          integrationError ? "Integration and cleanup failed" : "Test cleanup failed"
        );
      }
    }
    if (integrationError) throw integrationError;
  }
);
