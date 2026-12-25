import { createServer } from "node:http";
import assert from "node:assert/strict";
import { test } from "node:test";
import { startStorageShim } from "./storage-shim.mjs";

test("only permits configured preflight and forwards other requests unchanged", async () => {
  const upstream = createServer((req, res) => {
    res.end(`${req.method} ${req.url}`);
  });
  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const upstreamUrl = `http://127.0.0.1:${upstream.address().port}`;
  const shim = await startStorageShim({
    upstreamUrl,
    appOrigin: "http://127.0.0.1:3100",
    bucket: "farabak-admin-test-abc-worker",
  });
  try {
    const target = `${shim.origin}/farabak-admin-test-abc-worker/key?Signature=example`;
    const headers = {
      origin: "http://127.0.0.1:3100",
      "access-control-request-method": "PUT",
      "access-control-request-headers": "content-type",
    };
    const allowed = await fetch(target, { method: "OPTIONS", headers });
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get("access-control-allow-origin"), headers.origin);
    assert.equal(
      (
        await fetch(target, {
          method: "OPTIONS",
          headers: { ...headers, origin: "http://evil.example" },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(target, {
          method: "OPTIONS",
          headers: { ...headers, "access-control-request-method": "DELETE" },
        })
      ).status,
      403
    );
    assert.equal(
      await (await fetch(target, { method: "PUT", body: "x" })).text(),
      "PUT /farabak-admin-test-abc-worker/key?Signature=example"
    );
  } finally {
    await shim.close();
    await new Promise((resolve, reject) =>
      upstream.close((error) => (error ? reject(error) : resolve()))
    );
  }
});

test("rejects non-loopback upstream and invalid origins", async () => {
  await assert.rejects(
    startStorageShim({
      upstreamUrl: "https://example.com",
      appOrigin: "http://127.0.0.1:3100",
      bucket: "farabak-admin-test-abc-worker",
    })
  );
  await assert.rejects(
    startStorageShim({
      upstreamUrl: "http://127.0.0.1:9000",
      appOrigin: "https://example.com",
      bucket: "farabak-admin-test-abc-worker",
    })
  );
});
