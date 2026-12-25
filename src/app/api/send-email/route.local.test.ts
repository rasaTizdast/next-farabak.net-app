// @vitest-environment node
import { SignJWT } from "jose";
import { NextResponse } from "next/server";
import { afterEach, expect, it, vi } from "vitest";

const { mockRequireAuth } = vi.hoisted(() => ({ mockRequireAuth: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAuth: mockRequireAuth }));

import { startMailSink } from "../../../../scripts/admin-e2e/services.mjs";

let sink: Awaited<ReturnType<typeof startMailSink>> | undefined;
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.resetModules();
  mockRequireAuth.mockReset();
  await sink?.close();
  sink = undefined;
});

it("sends through the real route into the local SMTP sink", async () => {
  mockRequireAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
  sink = await startMailSink({ user: "test-user", password: "test-secret" });
  vi.stubEnv("MAIL_HOST", sink.host);
  vi.stubEnv("MAIL_PORT", String(sink.port));
  vi.stubEnv("MAIL_USER", "test-user");
  vi.stubEnv("MAIL_PASS", "test-secret");
  vi.stubEnv("MAIL_FROM", "sender@example.invalid");
  const { POST } = await import("./route");
  const response = await POST(
    new Request("http://localhost/api/send-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "recipient@example.invalid", subject: "test", text: "test body" }),
    })
  );
  expect(response.status).toBe(200);
  expect(sink.messages()).toHaveLength(1);
  expect(sink.messages()[0].recipients).toEqual(["recipient@example.invalid"]);
  expect(sink.messages()[0].data).toContain("test body");
});

it("denies unauthenticated arbitrary email delivery before SMTP", async () => {
  mockRequireAuth.mockResolvedValue(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
  sink = await startMailSink({ user: "test-user", password: "test-secret" });
  vi.stubEnv("MAIL_HOST", sink.host);
  vi.stubEnv("MAIL_PORT", String(sink.port));
  vi.stubEnv("MAIL_USER", "test-user");
  vi.stubEnv("MAIL_PASS", "test-secret");
  const { POST } = await import("./route");

  const response = await POST(
    new Request("http://localhost/api/send-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "attacker@example.invalid", subject: "test", text: "message" }),
    })
  );

  expect(response.status).toBe(401);
  expect(sink.messages()).toHaveLength(0);
});

it("rejects reset-template delivery without a valid recipient-bound token", async () => {
  mockRequireAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
  sink = await startMailSink({ user: "test-user", password: "test-secret" });
  vi.stubEnv("MAIL_HOST", sink.host);
  vi.stubEnv("MAIL_PORT", String(sink.port));
  vi.stubEnv("MAIL_USER", "test-user");
  vi.stubEnv("MAIL_PASS", "test-secret");
  vi.stubEnv("JWT_SECRET", "local-email-test-secret");
  const { POST } = await import("./route");

  const response = await POST(
    new Request("http://localhost/api/send-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        to: "recipient@example.invalid",
        template: "reset-password",
        templateData: { code: "123456" },
        resetToken: "invalid-token",
      }),
    })
  );

  expect(response.status).toBe(401);
  expect(sink.messages()).toHaveLength(0);
});

it("allows password-reset emails only to the signed recipient", async () => {
  mockRequireAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
  sink = await startMailSink({ user: "test-user", password: "test-secret" });
  vi.stubEnv("MAIL_HOST", sink.host);
  vi.stubEnv("MAIL_PORT", String(sink.port));
  vi.stubEnv("MAIL_USER", "test-user");
  vi.stubEnv("MAIL_PASS", "test-secret");
  const secret = "local-email-test-secret";
  vi.stubEnv("JWT_SECRET", secret);
  const code = "384721";
  const resetToken = await new SignJWT({ email: "recipient@example.invalid", code })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("2m")
    .sign(new TextEncoder().encode(secret));
  const { POST } = await import("./route");

  const rejected = await POST(
    new Request("http://localhost/api/send-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        to: "other@example.invalid",
        template: "reset-password",
        templateData: { code },
        resetToken,
      }),
    })
  );
  expect(rejected.status).toBe(401);
  expect(sink.messages()).toHaveLength(0);

  const accepted = await POST(
    new Request("http://localhost/api/send-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        to: "recipient@example.invalid",
        template: "reset-password",
        templateData: { code },
        resetToken,
      }),
    })
  );
  expect(accepted.status).toBe(200);
  expect(sink.messages()).toHaveLength(1);
  expect(sink.messages()[0].recipients).toEqual(["recipient@example.invalid"]);
});
