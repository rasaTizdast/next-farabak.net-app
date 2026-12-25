import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryRaw, transaction } = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: transaction } }));
vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn().mockResolvedValue({ userId: 1, role: "Admin" }),
}));

import { DELETE } from "./route";

const routeContext = { params: Promise.resolve({ warehouseId: "7" }) };

beforeEach(() => {
  vi.clearAllMocks();
  transaction.mockImplementation(async (work) => work({ $queryRaw: queryRaw }));
});

describe("DELETE /api/admin/warehouses/[warehouseId]", () => {
  it("blocks deleting a warehouse while any stock rows remain", async () => {
    queryRaw
      .mockResolvedValueOnce([{ warehouseid: 7 }])
      .mockResolvedValueOnce([{ rowCount: 1, productCount: 1, totalQuantity: 5 }]);

    const response = await DELETE(new Request("http://localhost"), routeContext);
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toMatchObject({
      code: "WAREHOUSE_HAS_STOCK",
      productCount: 1,
      totalQuantity: 5,
    });
    expect(body.error).toContain("موجودی");
    expect(queryRaw.mock.calls.map(([parts]) => parts.join(""))).toHaveLength(2);
    expect(queryRaw.mock.calls.some(([parts]) => parts.join("").includes("DELETE"))).toBe(false);
  });

  it("blocks deleting a warehouse when a zero-quantity stock row remains", async () => {
    queryRaw
      .mockResolvedValueOnce([{ warehouseid: 7 }])
      .mockResolvedValueOnce([{ rowCount: 1, productCount: 1, totalQuantity: 0 }]);

    const response = await DELETE(new Request("http://localhost"), routeContext);
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toMatchObject({
      code: "WAREHOUSE_HAS_STOCK",
      productCount: 1,
      totalQuantity: 0,
    });
    expect(queryRaw.mock.calls.map(([parts]) => parts.join(""))).toHaveLength(2);
    expect(queryRaw.mock.calls.some(([parts]) => parts.join("").includes("DELETE"))).toBe(false);
  });

  it("deletes an empty warehouse after locking and verifying it", async () => {
    const deletedWarehouse = { warehouseid: 7, name: "empty fixture", location: "test" };
    queryRaw
      .mockResolvedValueOnce([{ warehouseid: 7 }])
      .mockResolvedValueOnce([{ rowCount: 0, productCount: 0, totalQuantity: 0 }])
      .mockResolvedValueOnce([deletedWarehouse]);

    const response = await DELETE(new Request("http://localhost"), routeContext);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(deletedWarehouse);
    const statements = queryRaw.mock.calls.map(([parts]) => parts.join(""));
    expect(statements[0]).toContain("FOR UPDATE");
    expect(statements[1]).toContain("warehouseproduct");
    expect(statements[2]).toContain('DELETE FROM "support"."warehouse"');
  });

  it("returns 404 without checking or deleting stock for a missing warehouse", async () => {
    queryRaw.mockResolvedValueOnce([]);

    const response = await DELETE(new Request("http://localhost"), routeContext);

    expect(response.status).toBe(404);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });
});
