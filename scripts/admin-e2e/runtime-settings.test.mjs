import assert from "node:assert/strict";
import { test } from "node:test";

import { validateRuntimeSettings } from "./guard.mjs";

const provisioned = {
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
  jwtSecret: "fresh-test-jwt-secret",
  refreshSecret: "fresh-test-refresh-secret",
  storageAccessKey: "test-access",
  storageSecretKey: "test-secret",
  mailUser: "test-user",
  mailPassword: "test-password",
  mailFrom: "test@example.invalid",
};
const settings = {
  DATABASE_URL: provisioned.databaseUrl,
  ADMIN_E2E_CURRENCY_URL: provisioned.currencyUrl,
  ADMIN_E2E_DISABLE_SMTP_FALLBACK: "1",
  ADMIN_E2E_S3_PATH_STYLE: "1",
  ADMIN_E2E_NEXT_DIST_DIR: provisioned.nextDistDir,
  BASE_URL: provisioned.appOrigin,
  NEXT_PUBLIC_BASE_URL: provisioned.appOrigin,
  LIARA_ENDPOINT: provisioned.storageOrigin,
  LIARA_BUCKET_URL: `${provisioned.storageOrigin}/${provisioned.bucket}`,
  NEXT_PUBLIC_LIARA_BUCKET_URL: `${provisioned.storageOrigin}/${provisioned.bucket}`,
  LIARA_BUCKET_NAME: provisioned.bucket,
  LIARA_ACCESS_KEY: "test-access",
  LIARA_SECRET_KEY: "test-secret",
  MAIL_HOST: provisioned.mailHost,
  MAIL_PORT: provisioned.mailPort,
  MAIL_USER: "test-user",
  MAIL_PASS: "test-password",
  MAIL_FROM: "test@example.invalid",
  JWT_SECRET: provisioned.jwtSecret,
  REFRESH_TOKEN_SECRET: provisioned.refreshSecret,
};

test("accepts runtime settings matching independently supplied test resources", () => {
  assert.doesNotThrow(() => validateRuntimeSettings(settings, provisioned));
});
test("rejects a remote provisioned service even when runtime settings match it", () => {
  assert.throws(() =>
    validateRuntimeSettings(
      { ...settings, LIARA_ENDPOINT: "https://example.com" },
      { ...provisioned, storageOrigin: "https://example.com" }
    )
  );
});
for (const [name, change] of [
  ["inherited database", { DATABASE_URL: "postgresql://localhost/real" }],
  ["remote currency service", { ADMIN_E2E_CURRENCY_URL: "https://example.com/rate" }],
  ["missing currency service", { ADMIN_E2E_CURRENCY_URL: "" }],
  ["enabled SMTP fallback", { ADMIN_E2E_DISABLE_SMTP_FALLBACK: "" }],
  ["missing local storage addressing", { ADMIN_E2E_S3_PATH_STYLE: "" }],
  ["wrong Next output directory", { ADMIN_E2E_NEXT_DIST_DIR: ".next" }],
  ["remote storage endpoint", { LIARA_ENDPOINT: "https://example.com" }],
  ["remote public storage URL", { NEXT_PUBLIC_LIARA_BUCKET_URL: "https://example.com" }],
  ["wrong bucket", { LIARA_BUCKET_NAME: "existing-bucket" }],
  ["remote mail host", { MAIL_HOST: "example.com" }],
  ["wrong mail port", { MAIL_PORT: "587" }],
  ["remote application origin", { NEXT_PUBLIC_BASE_URL: "https://example.com" }],
  ["inherited jwt", { JWT_SECRET: "old-secret" }],
  ["missing storage credential", { LIARA_SECRET_KEY: "" }],
]) {
  test(`rejects ${name}`, () => {
    assert.throws(() => validateRuntimeSettings({ ...settings, ...change }, provisioned));
  });
}
