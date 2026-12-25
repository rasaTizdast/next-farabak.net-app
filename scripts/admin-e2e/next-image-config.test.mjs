import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import test from "node:test";

const envKeys = [
  "NODE_ENV",
  "ADMIN_E2E_NEXT_DIST_DIR",
  "ADMIN_E2E_S3_PATH_STYLE",
  "NEXT_PUBLIC_LIARA_BUCKET_URL",
];

async function loadConfig(overrides) {
  const previous = new Map(envKeys.map((key) => [key, process.env[key]]));
  for (const key of envKeys) {
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }

  try {
    const configUrl = pathToFileURL(`${process.cwd()}/next.config.mjs`);
    configUrl.searchParams.set("case", randomUUID());
    return (await import(configUrl.href)).default;
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const validTestEnvironment = {
  NODE_ENV: "development",
  ADMIN_E2E_NEXT_DIST_DIR: ".next-admin-e2e-ABC123",
  ADMIN_E2E_S3_PATH_STYLE: "1",
  NEXT_PUBLIC_LIARA_BUCKET_URL: "http://127.0.0.1:9000/farabak-admin-test-run123-worker1",
};

test("guarded local image optimization is limited to its exact test bucket", async () => {
  const config = await loadConfig(validTestEnvironment);

  assert.equal(config.images.dangerouslyAllowLocalIP, true);
  assert.equal(config.images.maximumRedirects, 0);
  assert.deepEqual(config.images.remotePatterns, [
    {
      protocol: "http",
      hostname: "127.0.0.1",
      port: "9000",
      pathname: "/farabak-admin-test-run123-worker1/**",
      search: "",
    },
  ]);
});

test("arbitrary loopback paths do not enable local image optimization", async () => {
  for (const bucketUrl of [
    "http://127.0.0.1:9000/",
    "http://127.0.0.1:9000/other-bucket",
    "http://127.0.0.1:9000/farabak-admin-test-run123-worker1/extra",
    "http://127.0.0.1:9000/farabak-admin-test-run123-worker1?redirect=1",
  ]) {
    const config = await loadConfig({
      ...validTestEnvironment,
      NEXT_PUBLIC_LIARA_BUCKET_URL: bucketUrl,
    });

    assert.equal(config.images.dangerouslyAllowLocalIP, false, bucketUrl);
    assert.equal(
      config.images.remotePatterns.some((pattern) => pattern.protocol === "http"),
      false,
      bucketUrl
    );
  }
});

test("production never enables local IP image optimization", async () => {
  const config = await loadConfig({ ...validTestEnvironment, NODE_ENV: "production" });

  assert.equal(config.images.dangerouslyAllowLocalIP, false);
});
