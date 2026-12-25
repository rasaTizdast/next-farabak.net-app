import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockAuth, mockPrisma, mockS3Instance } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {
    showcase_products: {
      findUnique: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
    },
  },
  mockS3Instance: {
    deleteObject: vi.fn().mockReturnValue({ promise: vi.fn().mockResolvedValue({}) }),
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ requireAuth: mockAuth }));
vi.mock("aws-sdk", () => ({
  S3: class {
    deleteObject(...args: unknown[]) {
      return mockS3Instance.deleteObject(...args);
    }
  },
}));

import { DELETE, PATCH } from "../route";

describe("DELETE /api/landingPage/showcase_products/[id]", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
    mockS3Instance.deleteObject.mockReturnValue({
      promise: vi.fn().mockResolvedValue({}),
    });
  });

  it("should delete a showcase product", async () => {
    mockPrisma.showcase_products.findUnique.mockResolvedValue({
      id: 1,
      image: "product-showCase/e2e-showcase.png",
    });
    mockPrisma.showcase_products.delete.mockResolvedValue({ id: 1 });

    const req = new Request("http://localhost/api/landingPage/showcase_products/1", {
      method: "DELETE",
    });
    const res = await DELETE(req as any, { params: Promise.resolve({ id: "1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.message).toContain("موفقیت");
    expect(mockPrisma.showcase_products.findUnique).toHaveBeenCalledWith({ where: { id: 1 } });
    expect(mockS3Instance.deleteObject).toHaveBeenCalledWith({
      Bucket: process.env.LIARA_BUCKET_NAME,
      Key: "product-showCase/e2e-showcase.png",
    });
    expect(mockPrisma.showcase_products.delete).toHaveBeenCalledWith({ where: { id: 1 } });
  });

  it("should preserve a showcase row when deleting its image fails", async () => {
    mockPrisma.showcase_products.findUnique.mockResolvedValue({
      id: 2,
      image: "product-showCase/failed-delete.png",
    });
    mockS3Instance.deleteObject.mockReturnValue({
      promise: vi.fn().mockRejectedValue(new Error("S3 delete failed")),
    });

    const req = new Request("http://localhost/api/landingPage/showcase_products/2", {
      method: "DELETE",
    });
    const res = await DELETE(req, { params: Promise.resolve({ id: "2" }) });

    expect(res.status).toBe(500);
    expect(mockPrisma.showcase_products.delete).not.toHaveBeenCalled();
  });

  it.each(["1e2", "01", "0", "9007199254740992"])(
    "should reject noncanonical showcase id %s before touching data or storage",
    async (id) => {
      const req = new Request(`http://localhost/api/landingPage/showcase_products/${id}`, {
        method: "DELETE",
      });
      const res = await DELETE(req, { params: Promise.resolve({ id }) });

      expect(res.status).toBe(400);
      expect(mockPrisma.showcase_products.findUnique).not.toHaveBeenCalled();
      expect(mockS3Instance.deleteObject).not.toHaveBeenCalled();
      expect(mockPrisma.showcase_products.delete).not.toHaveBeenCalled();
    }
  );

  it("should return 500 on error", async () => {
    mockPrisma.showcase_products.delete.mockRejectedValue(new Error("DB error"));

    const req = new Request("http://localhost/api/landingPage/showcase_products/1", {
      method: "DELETE",
    });
    const res = await DELETE(req as any, { params: Promise.resolve({ id: "1" }) });
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toContain("خطا");
  });
});

describe("PATCH /api/landingPage/showcase_products/[id]", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
  });

  it("should update the order of a showcase product", async () => {
    const updated = { id: 1, order: 5 };
    mockPrisma.showcase_products.update.mockResolvedValue(updated);

    const req = new Request("http://localhost/api/landingPage/showcase_products/1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: 5 }),
    });

    const res = await PATCH(req as any, { params: Promise.resolve({ id: "1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual(updated);
    expect(mockPrisma.showcase_products.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { order: 5 },
    });
  });

  it("should return 500 on error", async () => {
    mockPrisma.showcase_products.update.mockRejectedValue(new Error("DB error"));

    const req = new Request("http://localhost/api/landingPage/showcase_products/1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: 5 }),
    });

    const res = await PATCH(req as any, { params: Promise.resolve({ id: "1" }) });
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toContain("خطا");
  });
});
