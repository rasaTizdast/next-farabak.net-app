import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";

import { validateHomeStorageCleanup } from "../../cypress/admin.config.ts";

const storageOrigin = "http://127.0.0.1:3101";
const bucket = "farabak-admin-test-aaaaaaaaaaaaaaaaaaaaaaaa-unit";
const key =
  "slider-imgs/8cd2de18-b8f1-4522-9fc8-c74355719fdc-e2e-home-0123456789abcdef0123456789abcdef-slider.png";

function signedFixture() {
  const url = new URL(`/${bucket}/${key}`, storageOrigin);
  const expires = String(Math.floor(Date.now() / 1000) + 60);
  const signature = createHmac("sha1", "S3RVER")
    .update(`DELETE\n\n\n${expires}\n${url.pathname}`)
    .digest("base64");
  url.search = new URLSearchParams({
    AWSAccessKeyId: "S3RVER",
    Expires: expires,
    Signature: signature,
  }).toString();
  return { label: "slider", key, signedUrl: url.href };
}

test("accepts a signed fixture only at the runner storage origin", () => {
  const input = signedFixture();
  const accepted = validateHomeStorageCleanup(input, bucket, storageOrigin);
  assert.equal(accepted.signedUrl.href, input.signedUrl);
  assert.equal(accepted.objectUrl.href, `${storageOrigin}/${bucket}/${key}`);

  const alternate = new URL(input.signedUrl);
  alternate.port = "3102";
  assert.throws(
    () =>
      validateHomeStorageCleanup({ ...input, signedUrl: alternate.href }, bucket, storageOrigin),
    /does not match the manifest/
  );
});

test("requires a literal HTTP loopback origin in the storage manifest", () => {
  const input = signedFixture();
  for (const origin of [
    "https://127.0.0.1:3101",
    "http://localhost:3101",
    "http://127.1:3101",
    "http://fixture@127.0.0.1:3101",
    `${storageOrigin}/path`,
    `${storageOrigin}?query`,
    `${storageOrigin}#fragment`,
  ]) {
    assert.throws(
      () => validateHomeStorageCleanup(input, bucket, origin),
      /manifest must provide a literal HTTP loopback storage origin/,
      origin
    );
  }
});
