import { createServer, request as httpRequest } from "node:http";

import { makeStorageCorsConfig } from "./storage-cors.mjs";

// Local emulator adapter only: the proxy never terminates or rewrites signed data requests.
export async function startStorageShim({ upstreamUrl, appOrigin, bucket }) {
  makeStorageCorsConfig(appOrigin);
  let upstream;
  try {
    upstream = new URL(upstreamUrl);
  } catch {
    throw new Error("Invalid local storage upstream");
  }
  if (
    upstream.protocol !== "http:" ||
    upstream.hostname !== "127.0.0.1" ||
    !upstream.port ||
    upstream.origin !== upstreamUrl ||
    !/^farabak-admin-test-[a-z0-9-]+$/.test(bucket ?? "")
  ) {
    throw new Error("Invalid local storage upstream");
  }

  const server = createServer((req, res) => {
    if (req.method === "OPTIONS") {
      const allowedHeaders = (req.headers["access-control-request-headers"] ?? "")
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean);
      const pathname = (req.url ?? "").split("?")[0];
      if (
        req.headers.origin !== appOrigin ||
        !pathname.startsWith(`/${bucket}/`) ||
        !["PUT", "GET", "HEAD"].includes(req.headers["access-control-request-method"]) ||
        allowedHeaders.some((header) => header !== "content-type")
      ) {
        res.writeHead(403).end();
        return;
      }
      res
        .writeHead(204, {
          "access-control-allow-origin": appOrigin,
          "access-control-allow-methods": "PUT, GET, HEAD",
          "access-control-allow-headers": "content-type",
          vary: "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
        })
        .end();
      return;
    }
    const forward = httpRequest(
      {
        hostname: "127.0.0.1",
        port: upstream.port,
        method: req.method,
        path: req.url,
        headers: req.headers,
      },
      (response) => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
      }
    );
    forward.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(forward);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string" || address.address !== "127.0.0.1") {
    await new Promise((resolve) => server.close(resolve));
    throw new Error("Storage shim did not bind to loopback");
  }
  let closing;
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close() {
      closing ??= new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections();
      });
      return closing;
    },
  };
}
