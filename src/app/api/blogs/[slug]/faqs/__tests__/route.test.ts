import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    blogs: { findUnique: vi.fn() },
    blogFAQs: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "../route";

const routeContext = { params: Promise.resolve({ slug: "qr-protected-article" }) };

describe("GET /api/blogs/[slug]/faqs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not return FAQs for a QR-protected published article without its key", async () => {
    mockPrisma.blogs.findUnique.mockResolvedValue({
      id: 8,
      status: "Published",
      QrCode_key: "private-key",
      QrCode_expiryDays: "2099-12-31T23:59:59.000Z",
    });

    const response = await GET(
      new Request("https://example.test/api/blogs/qr-protected-article/faqs"),
      routeContext
    );

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("private answer");
    expect(mockPrisma.blogFAQs.findMany).not.toHaveBeenCalled();
  });

  it("returns FAQs only when the protected article's key matches", async () => {
    mockPrisma.blogs.findUnique.mockResolvedValue({
      id: 8,
      status: "Published",
      QrCode_key: "private-key",
      QrCode_expiryDays: "2099-12-31T23:59:59.000Z",
    });
    mockPrisma.blogFAQs.findMany.mockResolvedValue([
      { id: 3, question: "private question", answer: "private answer", order: 1 },
    ]);

    const response = await GET(
      new Request("https://example.test/api/blogs/qr-protected-article/faqs?key=private-key"),
      routeContext
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      faqs: [{ id: 3, question: "private question", answer: "private answer", order: 1 }],
    });
    expect(mockPrisma.blogFAQs.findMany).toHaveBeenCalledWith({
      where: { blog_id: 8, available: true },
      orderBy: { order: "asc" },
      select: { id: true, question: true, answer: true, order: true },
    });
  });

  it("allows ordinary FAQs for a Published article after its QR key expires", async () => {
    mockPrisma.blogs.findUnique.mockResolvedValue({
      id: 8,
      status: "Published",
      QrCode_key: "expired-key",
      QrCode_expiryDays: "2000-01-01T00:00:00.000Z",
    });
    mockPrisma.blogFAQs.findMany.mockResolvedValue([]);

    const response = await GET(
      new Request("https://example.test/api/blogs/qr-protected-article/faqs"),
      routeContext
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ faqs: [] });
  });
});
