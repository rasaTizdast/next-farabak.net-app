import { createServer } from "node:http";

import { SMTPServer } from "smtp-server";

// Test-only service: no inherited port, credentials, external calls, or writable state.
export async function startCurrencyService({ rate }) {
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
    throw new Error("A positive finite test currency rate is required");
  }

  const server = createServer((request, response) => {
    response.setHeader("cache-control", "no-store");
    if (request.url !== "/rate") {
      response.writeHead(404).end();
    } else if (request.method !== "GET") {
      response.writeHead(405, { allow: "GET" }).end();
    } else {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ rate }));
    }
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
    throw new Error("Currency service did not bind to loopback");
  }

  let closing;
  return {
    url: `http://127.0.0.1:${address.port}/rate`,
    close() {
      closing ??= new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections();
      });
      return closing;
    },
  };
}

// Captures mail only in memory; it never forwards messages or binds externally.
export async function startMailSink({ user, password }) {
  if (typeof user !== "string" || !user || typeof password !== "string" || !password) {
    throw new Error("Explicit test SMTP credentials are required");
  }
  const captured = [];
  const server = new SMTPServer({
    disabledCommands: ["STARTTLS"],
    authMethods: ["PLAIN", "LOGIN"],
    size: 1024 * 1024,
    onAuth(auth, _session, callback) {
      if (auth.username !== user || auth.password !== password) {
        callback(new Error("Invalid test SMTP credentials"));
      } else {
        callback(null, { user });
      }
    },
    onData(stream, session, callback) {
      const chunks = [];
      let bytes = 0;
      stream.on("data", (chunk) => {
        bytes += chunk.length;
        if (bytes <= 1024 * 1024) chunks.push(chunk);
      });
      stream.on("error", callback);
      stream.on("end", () => {
        if (stream.sizeExceeded || bytes > 1024 * 1024) {
          callback(new Error("Test message too large"));
          return;
        }
        captured.push({
          recipients: session.envelope.rcptTo.map((recipient) => recipient.address),
          data: Buffer.concat(chunks).toString("utf8"),
        });
        callback();
      });
    },
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.server.address();
  if (!address || typeof address === "string" || address.address !== "127.0.0.1") {
    await new Promise((resolve) => server.close(resolve));
    throw new Error("SMTP sink did not bind to loopback");
  }
  let closing;
  return {
    host: "127.0.0.1",
    port: address.port,
    messages: () => captured.map(({ recipients, data }) => ({ recipients: [...recipients], data })),
    close() {
      closing ??= new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      );
      return closing;
    },
  };
}
