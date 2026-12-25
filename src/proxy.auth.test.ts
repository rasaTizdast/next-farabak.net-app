// @vitest-environment node
import { jwtVerify, SignJWT } from "jose";
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    client: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

let proxy: typeof import("./proxy").proxy;
beforeAll(async () => {
  vi.stubEnv("JWT_SECRET", "test-secret");
  vi.stubEnv("REFRESH_TOKEN_SECRET", "test-refresh-secret");
  ({ proxy } = await import("./proxy"));
});
describe("authorization after refresh", () => {
  async function requestWithRefresh(
    role: string,
    path: string,
    accessToken?: string,
    currentUser = { role, authVersion: 0 },
    method = "GET"
  ) {
    mockPrisma.client.findUnique.mockResolvedValue({
      UserID: 42,
      Role: currentUser.role,
      AuthVersion: currentUser.authVersion,
    });
    const refreshToken = await new SignJWT({
      userId: 42,
      username: "test-user",
      role,
      authVersion: 0,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("test-refresh-secret"));
    const request = new NextRequest(`http://localhost:3000${path}`, { method });
    request.cookies.set("refreshToken", refreshToken);
    if (accessToken) request.cookies.set("accessToken", accessToken);
    return proxy(request);
  }

  it.each([undefined, "invalid-token"])(
    "denies public users access to admin after refreshing an access token (%s)",
    async (accessToken) => {
      const response = await requestWithRefresh("Public", "/admin/products", accessToken);
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe("http://localhost:3000/dashboard");
    }
  );

  it.each([undefined, "invalid-token"])(
    "redirects branch users away from restricted admin pages after refresh (%s)",
    async (accessToken) => {
      const response = await requestWithRefresh("Branch", "/admin/products", accessToken);
      expect(response.status).toBe(307);
      expect(new URL(response.headers.get("location")!).pathname).toBe("/admin/branches/my");
    }
  );

  it("lets an admin through after refresh and issues a replacement access cookie", async () => {
    const response = await requestWithRefresh("Admin", "/admin/products");
    expect(response.headers.get("x-middleware-next")).toBe("1");
    const token = response.cookies.get("accessToken")?.value;
    expect(token).toBeTruthy();
    const { payload } = await jwtVerify(token!, new TextEncoder().encode("test-secret"));
    expect(payload.role).toBe("Admin");
    expect(response.headers.get("x-middleware-request-cookie")).toContain(`accessToken=${token}`);
  });

  it("passes the dedicated refresh endpoint through without refreshing the same request", async () => {
    mockPrisma.client.findUnique.mockClear();

    const response = await requestWithRefresh(
      "Admin",
      "/api/auth/refresh-token",
      undefined,
      undefined,
      "POST"
    );

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.cookies.get("accessToken")).toBeUndefined();
    expect(mockPrisma.client.findUnique).not.toHaveBeenCalled();
  });

  it("preserves the refreshed cookie when redirecting a branch user", async () => {
    const response = await requestWithRefresh("Branch", "/admin/products");
    expect(response.cookies.get("accessToken")?.value).toBeTruthy();
  });

  it("allows the branch's own page after refresh", async () => {
    const response = await requestWithRefresh("Branch", "/admin/branches/my");
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.cookies.get("accessToken")?.value).toBeTruthy();
  });

  it("rejects a refresh token after the user's role and auth version change", async () => {
    const response = await requestWithRefresh("Admin", "/admin/products", undefined, {
      role: "Public",
      authVersion: 1,
    });

    expect(response.headers.get("location")).toBe("http://localhost:3000/auth/login");
    expect(response.cookies.get("accessToken")?.value).toBe("");
    expect(mockPrisma.client.findUnique).toHaveBeenCalledWith({
      where: { UserID: 42 },
      select: { UserID: true, Role: true, AuthVersion: true },
    });
  });

  it("rejects an expired refresh token", async () => {
    const token = await new SignJWT({ userId: 42, username: "test-user", role: "Admin" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1 second ago")
      .sign(new TextEncoder().encode("test-refresh-secret"));
    const request = new NextRequest("http://localhost:3000/admin/products");
    request.cookies.set("refreshToken", token);
    const response = await proxy(request);
    expect(response.headers.get("location")).toBe("http://localhost:3000/auth/login");
    expect(response.cookies.get("accessToken")?.value).toBe("");
  });
});
