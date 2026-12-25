import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockAuth, mockPrisma, mockS3Instance } = vi.hoisted(() => {
  const instance = {
    deleteObject: vi.fn().mockReturnValue({ promise: vi.fn().mockResolvedValue({}) }),
  };
  return {
    mockAuth: vi.fn(),
    mockPrisma: {
      sliders: {
        findFirst: vi.fn(),
        delete: vi.fn(),
      },
    },
    mockS3Instance: instance,
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ requireAuth: mockAuth }));
vi.mock("aws-sdk", () => ({
  S3: class {
    constructor() {}
    deleteObject(...args: unknown[]) {
      return mockS3Instance.deleteObject(...args);
    }
  },
}));

import { DELETE } from "../route";

describe("DELETE /api/landingPage/sliders/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
  });

  it("should delete a slider and its S3 image", async () => {
    const slider = { id: 1, image_URL: "slider-imgs/test-image.jpg" };
    mockPrisma.sliders.findFirst.mockResolvedValue(slider);
    mockPrisma.sliders.delete.mockResolvedValue(slider);

    const req = new Request("http://localhost/api/landingPage/sliders/1", { method: "DELETE" });
    const res = await DELETE(req as any, { params: Promise.resolve({ id: "1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.message).toContain("موفقیت");
    expect(mockPrisma.sliders.delete).toHaveBeenCalledWith({ where: { id: 1 } });
    expect(mockS3Instance.deleteObject).toHaveBeenCalledWith({
      Bucket: process.env.LIARA_BUCKET_NAME,
      Key: "slider-imgs/test-image.jpg",
    });
  });

  it("should delete a legacy slider image stored as a filename", async () => {
    const slider = { id: 3, image_URL: "legacy-image.jpg" };
    mockPrisma.sliders.findFirst.mockResolvedValue(slider);
    mockPrisma.sliders.delete.mockResolvedValue(slider);

    const req = new Request("http://localhost/api/landingPage/sliders/3", { method: "DELETE" });
    const res = await DELETE(req, { params: Promise.resolve({ id: "3" }) });

    expect(res.status).toBe(200);
    expect(mockS3Instance.deleteObject).toHaveBeenCalledWith({
      Bucket: process.env.LIARA_BUCKET_NAME,
      Key: "slider-imgs/legacy-image.jpg",
    });
  });

  it.each(["1e2", "01", "0", "9007199254740992"])(
    "should reject noncanonical slider id %s before touching data or storage",
    async (id) => {
      const req = new Request(`http://localhost/api/landingPage/sliders/${id}`, {
        method: "DELETE",
      });
      const res = await DELETE(req, { params: Promise.resolve({ id }) });

      expect(res.status).toBe(400);
      expect(mockPrisma.sliders.findFirst).not.toHaveBeenCalled();
      expect(mockS3Instance.deleteObject).not.toHaveBeenCalled();
      expect(mockPrisma.sliders.delete).not.toHaveBeenCalled();
    }
  );

  it("should delete slider without S3 image", async () => {
    const slider = { id: 2, image_URL: null };
    mockPrisma.sliders.findFirst.mockResolvedValue(slider);
    mockPrisma.sliders.delete.mockResolvedValue(slider);

    const req = new Request("http://localhost/api/landingPage/sliders/2", { method: "DELETE" });
    const res = await DELETE(req as any, { params: Promise.resolve({ id: "2" }) });

    expect(res.status).toBe(200);
    expect(mockS3Instance.deleteObject).not.toHaveBeenCalled();
  });

  it("should return 500 on error", async () => {
    mockPrisma.sliders.findFirst.mockRejectedValue(new Error("DB error"));

    const req = new Request("http://localhost/api/landingPage/sliders/1", { method: "DELETE" });
    const res = await DELETE(req as any, { params: Promise.resolve({ id: "1" }) });
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toContain("خطا");
  });
});
