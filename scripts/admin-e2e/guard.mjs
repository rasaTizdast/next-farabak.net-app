// This validates supplied identities only. The caller must independently read
// the marker from the database and prove its provisioning ownership.
export function validateEnvironment({
  appOrigin,
  databaseUrl,
  databasePort,
  runId,
  workerId,
  marker,
  services,
}) {
  const fail = () => {
    throw new Error("Refusing unsafe admin test environment");
  };
  const localUrl = (value, protocols) => {
    let url;
    try {
      url = new URL(value);
    } catch {
      return fail();
    }
    if (
      !protocols.includes(url.protocol) ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
      fail();
    return url;
  };

  if (!/^[a-z0-9]+$/.test(runId ?? "") || !/^[a-z0-9]+$/.test(workerId ?? "")) fail();
  if (!marker || marker.runId !== runId || marker.workerId !== workerId) fail();
  const app = localUrl(appOrigin, ["http:"]);
  if (app.username || app.password || app.pathname !== "/" || app.search || app.hash) fail();
  const db = localUrl(databaseUrl, ["postgres:", "postgresql:"]);
  if (
    !databasePort ||
    (db.port || "5432") !== databasePort ||
    db.pathname !== `/farabak_app_test_admin_${runId}_${workerId}` ||
    db.search ||
    db.hash
  )
    fail();
  if (!services || Object.keys(services).sort().join(",") !== "mail,storage") fail();
  for (const value of Object.values(services)) {
    const service = localUrl(value, ["http:"]);
    if (service.username || service.password || service.search || service.hash) fail();
  }
}

// Compares effective process settings with values produced by a separate provisioner.
// This does not establish ownership or prevent .env loading.
export function validateRuntimeSettings(settings, provisioned) {
  const fail = () => {
    throw new Error("Refusing unsafe admin test runtime settings");
  };
  if (!settings || !provisioned) fail();
  const { runId, workerId } = provisioned;
  if (!/^[a-z0-9]+$/.test(runId ?? "") || !/^[a-z0-9]+$/.test(workerId ?? "")) fail();

  const localUrl = (value, protocols) => {
    let url;
    try {
      url = new URL(value);
    } catch {
      return fail();
    }
    if (
      !protocols.includes(url.protocol) ||
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.search ||
      url.hash
    )
      fail();
    return url;
  };
  const app = localUrl(provisioned.appOrigin, ["http:"]);
  const storage = localUrl(provisioned.storageOrigin, ["http:"]);
  const db = localUrl(provisioned.databaseUrl, ["postgres:", "postgresql:"]);
  const currency = localUrl(provisioned.currencyUrl, ["http:"]);
  if (
    app.username ||
    app.password ||
    app.pathname !== "/" ||
    storage.username ||
    storage.password ||
    storage.pathname !== "/" ||
    currency.username ||
    currency.password ||
    !currency.port ||
    db.pathname !== `/farabak_app_test_admin_${runId}_${workerId}` ||
    provisioned.bucket !== `farabak-admin-test-${runId}-${workerId}` ||
    !/^\.next-admin-e2e-[A-Za-z0-9]{6}$/.test(provisioned.nextDistDir ?? "") ||
    !["127.0.0.1", "localhost", "::1"].includes(provisioned.mailHost) ||
    !/^(?:[1-9]\d{0,4})$/.test(provisioned.mailPort ?? "") ||
    Number(provisioned.mailPort) > 65535
  )
    fail();

  const expected = {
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
    LIARA_ACCESS_KEY: provisioned.storageAccessKey,
    LIARA_SECRET_KEY: provisioned.storageSecretKey,
    MAIL_HOST: provisioned.mailHost,
    MAIL_PORT: provisioned.mailPort,
    MAIL_USER: provisioned.mailUser,
    MAIL_PASS: provisioned.mailPassword,
    MAIL_FROM: provisioned.mailFrom,
    JWT_SECRET: provisioned.jwtSecret,
    REFRESH_TOKEN_SECRET: provisioned.refreshSecret,
  };
  if (
    Object.entries(expected).some(
      ([key, value]) => typeof value !== "string" || value.length === 0 || settings[key] !== value
    )
  )
    fail();
  if (provisioned.jwtSecret === provisioned.refreshSecret) fail();
}
