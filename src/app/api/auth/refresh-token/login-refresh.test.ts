// @vitest-environment node
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { NextResponse } from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

const { findFirst, findUnique } = vi.hoisted(() => ({ findFirst: vi.fn(), findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { client: { findFirst, findUnique } } }));

let login: typeof import("../login/route").POST;
let refresh: typeof import("./route").POST;

beforeAll(async () => {
  vi.stubEnv("JWT_SECRET", "test-login-access-secret");
  vi.stubEnv("REFRESH_TOKEN_SECRET", "test-login-refresh-secret");
  ({ POST: login } = await import("../login/route"));
  ({ POST: refresh } = await import("./route"));
  findFirst.mockResolvedValue({
    UserID: 42,
    Username: "testadmin",
    Email: "test@example.invalid",
    Role: "Admin",
    AuthVersion: 0,
    Password: [{ Password1: await bcrypt.hash("test-password", 4) }],
  });
  findUnique.mockResolvedValue({
    UserID: 42,
    Username: "testadmin",
    Role: "Admin",
    AuthVersion: 0,
  });
});

describe("login-issued refresh token", () => {
  async function loginToken() {
    const response = await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: "testadmin", password: "test-password" }),
      })
    );
    expect(response.status).toBe(200);
    expect(response).toBeInstanceOf(NextResponse);
    const token = (response as NextResponse).cookies.get("refreshToken")?.value;
    expect(token).toBeTruthy();
    return token!;
  }

  it("accepts a login-issued numeric user ID and signs the renewed access token", async () => {
    const token = await loginToken();
    const response = await refresh(
      new Request("http://localhost/api/auth/refresh-token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken: token }),
      })
    );
    expect(response.status).toBe(200);
    const renewed = response.cookies.get("accessToken")?.value;
    expect(renewed).toBeTruthy();
    const { payload } = await jwtVerify(
      renewed!,
      new TextEncoder().encode("test-login-access-secret")
    );
    expect(payload).toMatchObject({
      userId: 42,
      username: "testadmin",
      role: "Admin",
      authVersion: 0,
    });
  });

  it("uses the refresh cookie when a JSON request has no token field", async () => {
    const token = await loginToken();
    const response = await refresh(
      new Request("http://localhost/api/auth/refresh-token", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: `other=x;refreshToken=${token}` },
        body: "{}",
      })
    );
    expect(response.status).toBe(200);
    expect(response.cookies.get("accessToken")?.value).toBeTruthy();
  });

  it.each(["expired", "wrong signature"])("rejects a %s refresh token", async (failure) => {
    const token = await new SignJWT({ userId: 42, username: "testadmin", role: "Admin" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime(failure === "expired" ? "1 second ago" : "1h")
      .sign(
        new TextEncoder().encode(
          failure === "wrong signature" ? "wrong-secret" : "test-login-refresh-secret"
        )
      );
    const response = await refresh(
      new Request("http://localhost/api/auth/refresh-token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken: token }),
      })
    );
    expect(response.status).toBe(401);
    expect(response.cookies.get("accessToken")).toBeUndefined();
  });

  it("rejects an otherwise valid refresh token after the user's role changes", async () => {
    const token = await new SignJWT({
      userId: 42,
      username: "testadmin",
      role: "Admin",
      authVersion: 0,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("test-login-refresh-secret"));
    findUnique.mockResolvedValueOnce({
      UserID: 42,
      Username: "testadmin",
      Role: "Public",
      AuthVersion: 1,
    });

    const response = await refresh(
      new Request("http://localhost/api/auth/refresh-token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken: token }),
      })
    );

    expect(response.status).toBe(401);
    expect(response.cookies.get("accessToken")).toBeUndefined();
  });
});
