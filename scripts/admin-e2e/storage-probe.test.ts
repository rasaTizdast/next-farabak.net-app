import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

import { S3 } from "aws-sdk";
import { expect, it, vi } from "vitest";

import { makeStorageCorsConfig } from "./storage-cors.mjs";
import { startStorageShim } from "./storage-shim.mjs";

vi.mock("@/lib/auth", () => ({ requireAuth: async () => ({ role: "Admin" }) }));

it("uses a local preflight shim and exercises real signed upload and rejection", async () => {
  const moduleRoot = process.env.ADMIN_E2E_S3RVER_ROOT;
  if (!moduleRoot || !path.isAbsolute(moduleRoot))
    throw new Error("Explicit test S3 server installation is required");
  const load = createRequire(path.join(moduleRoot, "probe.js"));
  const S3rver = load("s3rver");
  const directory = await mkdtemp(path.join(tmpdir(), "farabak-storage-route-probe-"));
  const bucket = `farabak-admin-test-${randomUUID().replaceAll("-", "")}`;
  const instance = new S3rver({
    address: "127.0.0.1",
    port: 0,
    directory,
    silent: true,
    resetOnClose: false,
    configureBuckets: [{ name: bucket, configs: [makeStorageCorsConfig("http://127.0.0.1:3100")] }],
  });
  const address = await instance.run();
  if (address.address !== "127.0.0.1") {
    await instance.close();
    throw new Error("Unexpected S3 server address");
  }
  const shim = await startStorageShim({
    upstreamUrl: `http://127.0.0.1:${address.port}`,
    appOrigin: "http://127.0.0.1:3100",
    bucket,
  }).catch(async (error: unknown) => {
    await instance.close();
    throw error;
  });
  const endpoint = shim.origin;
  vi.stubEnv("ADMIN_E2E_S3_PATH_STYLE", "1");
  vi.stubEnv("LIARA_ENDPOINT", endpoint);
  vi.stubEnv("LIARA_ACCESS_KEY", "S3RVER");
  vi.stubEnv("LIARA_SECRET_KEY", "S3RVER");
  vi.stubEnv("LIARA_BUCKET_NAME", bucket);
  const s3 = new S3({
    endpoint,
    s3ForcePathStyle: true,
    accessKeyId: "S3RVER",
    secretAccessKey: "S3RVER",
    maxRetries: 0,
  });
  const folder = `test-${randomUUID()}`;
  const key = `productImages/${folder}/${folder}-banner.png`;
  try {
    const { POST } = await import("../../src/app/api/s3/upload/route");
    const response = await POST(
      new Request("http://localhost/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "productImage",
          folderName: folder,
          imageType: "banner",
          contentType: "image/png",
        }),
      })
    );
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(new URL(result.uploadUrl).origin).toBe(endpoint);
    const preflight = await fetch(result.uploadUrl, {
      method: "OPTIONS",
      headers: {
        origin: "http://127.0.0.1:3100",
        "access-control-request-method": "PUT",
        "access-control-request-headers": "content-type",
      },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:3100");
    const unauthorized = await fetch(result.uploadUrl, {
      method: "OPTIONS",
      headers: {
        origin: "http://untrusted.example",
        "access-control-request-method": "PUT",
      },
    });
    expect(unauthorized.status).toBe(403);
    const altered = new URL(result.uploadUrl);
    altered.searchParams.set("Signature", "invalid");
    const rejected = await fetch(altered, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: "unauthorized",
    });
    expect(rejected.status).toBe(403);
    const uploaded = await fetch(result.uploadUrl, {
      method: "PUT",
      headers: { "content-type": "image/png", origin: "http://127.0.0.1:3100" },
      body: "owned object",
    });
    expect(uploaded.status).toBe(200);
    expect(uploaded.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:3100");
    expect((await s3.getObject({ Bucket: bucket, Key: key }).promise()).Body?.toString()).toBe(
      "owned object"
    );
  } finally {
    try {
      await s3.deleteObject({ Bucket: bucket, Key: key }).promise();
      await expect(s3.headObject({ Bucket: bucket, Key: key }).promise()).rejects.toMatchObject({
        statusCode: 404,
      });
      await s3.deleteBucket({ Bucket: bucket }).promise();
    } finally {
      try {
        await shim.close();
      } finally {
        await instance.close();
        vi.unstubAllEnvs();
        console.log(`Owned temporary storage directory: ${directory}`);
      }
    }
  }
});
