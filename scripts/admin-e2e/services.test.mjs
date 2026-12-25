import assert from "node:assert/strict";
import { test } from "node:test";

import { startCurrencyService } from "./services.mjs";

test("currency service binds loopback, serves its fixed rate, and stops", async () => {
  const service = await startCurrencyService({ rate: 123456 });
  assert.match(service.url, /^http:\/\/127\.0\.0\.1:\d+\/rate$/);
  try {
    const response = await fetch(service.url);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { rate: 123456 });
    assert.equal((await fetch(service.url, { method: "POST" })).status, 405);
    assert.equal((await fetch(new URL("/other", service.url))).status, 404);
  } finally {
    await service.close();
  }
  await assert.rejects(fetch(service.url));
  await service.close();
});

for (const rate of [0, -1, Infinity, NaN, "123", null]) {
  test(`currency service rejects invalid rate ${String(rate)}`, async () => {
    await assert.rejects(startCurrencyService({ rate }));
  });
}

test("SMTP sink captures authenticated mail locally and stops", async () => {
  const { createTransport } = await import("nodemailer");
  const { startMailSink } = await import("./services.mjs");
  const sink = await startMailSink({ user: "test-user", password: "test-secret" });
  const transport = createTransport({
    host: sink.host,
    port: sink.port,
    secure: false,
    auth: { user: "test-user", pass: "test-secret" },
  });
  try {
    await transport.sendMail({
      from: "sender@example.invalid",
      to: "recipient@example.invalid",
      subject: "test subject",
      text: "test body",
    });
    const messages = sink.messages();
    assert.equal(messages.length, 1);
    assert.deepEqual(messages[0].recipients, ["recipient@example.invalid"]);
    assert.match(messages[0].data, /test body/);
    messages.length = 0;
    assert.equal(sink.messages().length, 1);
  } finally {
    transport.close();
    await sink.close();
  }
  await sink.close();
});

test("SMTP sink rejects incorrect credentials", async () => {
  const { createTransport } = await import("nodemailer");
  const { startMailSink } = await import("./services.mjs");
  const sink = await startMailSink({ user: "test-user", password: "test-secret" });
  const transport = createTransport({
    host: sink.host,
    port: sink.port,
    secure: false,
    auth: { user: "test-user", pass: "wrong" },
  });
  try {
    await assert.rejects(
      transport.sendMail({
        from: "sender@example.invalid",
        to: "recipient@example.invalid",
        subject: "no",
        text: "no",
      })
    );
    assert.equal(sink.messages().length, 0);
  } finally {
    transport.close();
    await sink.close();
  }
});
