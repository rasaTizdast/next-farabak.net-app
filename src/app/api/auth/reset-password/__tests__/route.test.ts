import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockJwtVerify, mockPasswords, mockPrisma } = vi.hoisted(() => ({
  mockJwtVerify: vi.fn(),
  mockPasswords: [{ PasswordId: 1, UserId: 7, Password1: "old-hash", Active: true }],
  mockPrisma: {
    client: { findFirst: vi.fn() },
    password: {
      create: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("jose", () => ({ jwtVerify: (...args: unknown[]) => mockJwtVerify(...args) }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("bcryptjs", () => ({ default: { hash: vi.fn() } }));

import { POST } from "../route";

const mockedBcrypt = vi.mocked(bcrypt);

function makeRequest(cookie = "passwordResetToken=valid-reset-token") {
  return new Request("http://localhost/api/auth/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      email: "test@example.invalid",
      code: "123456",
      newPassword: "new-password",
    }),
  });
}

describe("POST /api/auth/reset-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPasswords.splice(0, mockPasswords.length, {
      PasswordId: 1,
      UserId: 7,
      Password1: "old-hash",
      Active: true,
    });
    mockJwtVerify.mockResolvedValue({ payload: { email: "test@example.invalid", code: "123456" } });
    mockPrisma.client.findFirst.mockResolvedValue({ UserID: 7 });
    mockedBcrypt.hash.mockResolvedValue("new-hash" as never);
    mockPrisma.password.create.mockImplementation(async ({ data }) => {
      mockPasswords.push({ PasswordId: 2, ...data });
      return { PasswordId: 2, ...data };
    });
    mockPrisma.password.updateMany.mockImplementation(async ({ data }) => {
      for (const password of mockPasswords) {
        if (password.UserId === 7) password.Active = data.Active;
      }
      return { count: mockPasswords.length };
    });
    mockPrisma.$transaction.mockImplementation(async (callback) => {
      const before = structuredClone(mockPasswords);
      try {
        return await callback({ client: mockPrisma.client, password: mockPrisma.password });
      } catch (error) {
        mockPasswords.splice(0, mockPasswords.length, ...before);
        throw error;
      }
    });
  });

  it("preserves the current password if deactivation fails during reset", async () => {
    mockPrisma.password.updateMany.mockRejectedValueOnce(new Error("password update failed"));

    const response = await POST(makeRequest());

    expect(response.status).toBe(500);
    expect(
      mockPasswords.filter(({ Active }) => Active).map(({ PasswordId }) => PasswordId)
    ).toEqual([1]);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.password.create).not.toHaveBeenCalled();
  });

  it("does not accept a reset token sent in the request body", async () => {
    const response = await POST(
      new Request("http://localhost/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "test@example.invalid",
          code: "123456",
          newPassword: "new-password",
          resetToken: "valid-reset-token",
        }),
      })
    );

    expect(response.status).toBe(400);
    expect(mockJwtVerify).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("clears the HttpOnly reset cookie after a successful password change", async () => {
    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie");
    expect(cookie).toContain("passwordResetToken=");
    expect(cookie).toContain("Path=/api/auth");
    expect(cookie).toContain("Max-Age=0");
    expect(cookie).toContain("HttpOnly");
  });
});
