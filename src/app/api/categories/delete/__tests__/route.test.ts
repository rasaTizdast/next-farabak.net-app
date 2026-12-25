import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockPrisma, mockTx } = vi.hoisted(() => {
  const tx = {
    category: { findUnique: vi.fn(), delete: vi.fn() },
    categoryContent: { findUnique: vi.fn(), delete: vi.fn(), deleteMany: vi.fn() },
    product: { findMany: vi.fn() },
  };

  return {
    mockAuth: vi.fn(),
    mockPrisma: { $transaction: vi.fn() },
    mockTx: tx,
  };
});

vi.mock("@/lib/auth", () => ({ requireAuth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

import { DELETE } from "../route";

function makeRequest(body: unknown) {
  return new Request("http://localhost/api/categories/delete", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("DELETE /api/categories/delete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ role: "Admin" });
    mockPrisma.$transaction.mockImplementation((callback) => callback(mockTx));
    mockTx.category.findUnique.mockResolvedValue({
      CategoryID: 7,
      CategoryContent: [{ CategoryContentId: 1 }],
    });
    mockTx.categoryContent.findUnique.mockResolvedValue({ CategoryContentId: 1 });
    mockTx.product.findMany.mockResolvedValue([]);
  });

  it("refuses to delete a category referenced by a product and leaves its records untouched", async () => {
    mockTx.product.findMany.mockResolvedValue([
      { ProductId: 91, CategoryId: 7, CategoryContentId: "1" },
    ]);

    const response = await DELETE(makeRequest({ categoryId: 7 }));

    expect(response.status).toBe(409);
    expect(mockTx.categoryContent.deleteMany).not.toHaveBeenCalled();
    expect(mockTx.category.delete).not.toHaveBeenCalled();
    expect(mockTx.categoryContent.delete).not.toHaveBeenCalled();
  });

  it("does not treat a substring-only product ID as a subcategory reference", async () => {
    mockTx.product.findMany.mockResolvedValue([
      { ProductId: 92, CategoryId: 8, CategoryContentId: "10" },
    ]);

    const response = await DELETE(makeRequest({ categoryId: 7 }));

    expect(response.status).toBe(200);
    expect(mockTx.product.findMany).toHaveBeenCalledWith({
      where: {
        OR: [{ CategoryId: 7 }, { CategoryContentId: { contains: "1" } }],
      },
      select: { ProductId: true, CategoryId: true, CategoryContentId: true },
    });
    expect(mockTx.categoryContent.deleteMany).toHaveBeenCalledWith({ where: { CategoryID: 7 } });
    expect(mockTx.category.delete).toHaveBeenCalledWith({ where: { CategoryID: 7 } });
  });

  it("refuses to delete a referenced subcategory without mutating product data", async () => {
    mockTx.product.findMany.mockResolvedValue([
      { ProductId: 91, CategoryId: 8, CategoryContentId: "10, 1, 21" },
    ]);

    const response = await DELETE(makeRequest({ subCategoryId: "1" }));

    expect(response.status).toBe(409);
    expect(mockTx.product.findMany).toHaveBeenCalledWith({
      where: {
        OR: [{ CategoryContentId: { contains: "1" } }],
      },
      select: { ProductId: true, CategoryId: true, CategoryContentId: true },
    });
    expect(mockTx.categoryContent.delete).not.toHaveBeenCalled();
  });

  it("deletes an unreferenced subcategory without deleting products", async () => {
    const response = await DELETE(makeRequest({ subCategoryId: 1 }));

    expect(response.status).toBe(200);
    expect(mockTx.categoryContent.delete).toHaveBeenCalledWith({
      where: { CategoryContentId: 1 },
    });
    expect(mockTx.category.delete).not.toHaveBeenCalled();
  });

  it("rejects missing, ambiguous, and malformed IDs before opening a transaction", async () => {
    expect((await DELETE(makeRequest({}))).status).toBe(400);
    expect((await DELETE(makeRequest({ categoryId: "7abc" }))).status).toBe(400);
    expect((await DELETE(makeRequest({ categoryId: 7, subCategoryId: 1 }))).status).toBe(400);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});
