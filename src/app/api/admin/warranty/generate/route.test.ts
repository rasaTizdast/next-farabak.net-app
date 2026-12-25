import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, requireAuth } = vi.hoisted(() => ({
  prisma: { $queryRaw: vi.fn(), branch: { findMany: vi.fn() } },
  requireAuth: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth }));
vi.mock("@/lib/prisma", () => ({ prisma }));

import { POST } from "./route";

function makeRequest(body: Record<string, unknown>) {
  return new Request("http://localhost/api/admin/warranty/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/admin/warranty/generate", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    prisma.$queryRaw.mockReset();
    prisma.branch.findMany.mockReset();
    prisma.branch.findMany.mockResolvedValue([{ name: "Branch", location: "BR" }]);
    requireAuth.mockReset();
    requireAuth.mockResolvedValue({ userId: 7, role: "Admin" });
  });

  it.each(["Admin", "Branch"])("generates a code for %s without persisting it", async (role) => {
    requireAuth.mockResolvedValue({ userId: 7, role });
    prisma.$queryRaw.mockResolvedValue([]);
    vi.spyOn(Math, "random").mockReturnValue(0.999999999);

    const response = await POST(makeRequest({ branchCode: "BR", yearMonth: "1405" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ warrantyCode: "BR-1405-ZZZZZX" });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it("rejects a Branch code outside the user's associated branch prefixes", async () => {
    requireAuth.mockResolvedValue({ userId: 7, role: "Branch" });
    prisma.branch.findMany.mockResolvedValue([{ name: "Branch", location: "BR" }]);

    const response = await POST(makeRequest({ branchCode: "OTHER", yearMonth: "1405" }));

    expect(response.status).toBe(403);
    expect(prisma.branch.findMany).toHaveBeenCalledWith({
      where: { UserID: 7 },
      select: { name: true, location: true },
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("retries when the candidate code already exists", async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([{ warrantycode: "BR-1405-ZZZZZX" }])
      .mockResolvedValue([]);
    vi.spyOn(Math, "random").mockReturnValueOnce(0.999999999).mockReturnValueOnce(0.5);

    const response = await POST(makeRequest({ branchCode: "BR", yearMonth: "1405" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ warrantyCode: "BR-1405-I" });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it("rejects other authenticated roles before querying warranty codes", async () => {
    requireAuth.mockResolvedValue({ userId: 7, role: "Public" });

    const response = await POST(makeRequest({ branchCode: "BR", yearMonth: "1405" }));

    expect(response.status).toBe(401);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("rejects missing branch/date fields before querying warranty codes", async () => {
    const response = await POST(makeRequest({ branchCode: "BR" }));

    expect(response.status).toBe(400);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("returns 500 when the uniqueness lookup fails", async () => {
    prisma.$queryRaw.mockRejectedValue(new Error("database unavailable"));

    const response = await POST(makeRequest({ branchCode: "BR", yearMonth: "1405" }));

    expect(response.status).toBe(500);
  });
});
