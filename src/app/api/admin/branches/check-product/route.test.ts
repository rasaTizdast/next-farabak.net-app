import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, requireAuth } = vi.hoisted(() => ({
  prisma: { $queryRaw: vi.fn() },
  requireAuth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/auth", () => ({ requireAuth }));

import { GET } from "./route";

function makeRequest(branchId: number, productId: number, invoiceId: number) {
  return new Request(
    `http://localhost/api/admin/branches/check-product?branchId=${branchId}&productId=${productId}&invoiceId=${invoiceId}`
  );
}

describe("GET /api/admin/branches/check-product", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAuth.mockResolvedValue({ userId: "41", role: "Branch" });
  });

  it("denies a Branch from checking a product on another owner's invoice", async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([{ branchid: 8 }])
      .mockResolvedValueOnce([{ UserId: 42 }]);

    const response = await GET(makeRequest(8, 12, 900));

    expect(response.status).toBe(403);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(prisma.$queryRaw.mock.calls[1][0].join(" ")).toContain('"UserId"');
  });

  it("reports a product on the authenticated Branch owner's invoice", async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([{ branchid: 8 }])
      .mockResolvedValueOnce([{ UserId: 41 }])
      .mockResolvedValueOnce([{ count: 1 }])
      .mockResolvedValueOnce([{ count: 0 }]);

    const response = await GET(makeRequest(8, 12, 901));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ hasProduct: true });
  });

  it("reports false when the owner's invoice does not contain the product", async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([{ branchid: 8 }])
      .mockResolvedValueOnce([{ UserId: 41 }])
      .mockResolvedValueOnce([{ count: 0 }]);

    const response = await GET(makeRequest(8, 12, 902));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ hasProduct: false });
  });
});
