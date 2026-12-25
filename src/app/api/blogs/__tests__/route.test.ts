import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    blogs: { findMany: vi.fn() },
  },
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "../route";

describe("GET /api/blogs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns published blogs with approved comment count and likes count", async () => {
    mockPrisma.blogs.findMany.mockResolvedValue([
      {
        id: 1,
        title: "Test Blog",
        SEO_Title: "SEO Title",
        slug: "test-blog",
        image_URL: "http://img.test/1.jpg",
        image_alt: "alt text",
        created_at: "2025-01-01",
        status: "Published",
        views_count: 100,
        content: "content",
        author: "Author",
        SEO_description: "desc",
        BlogCategories: [
          { Categories: { name: "Tech", slug: "tech" } },
          { Categories: { name: "News", slug: "news" } },
        ],
        Comments: [{ id: 1 }, { id: 2 }],
        _count: { publicComments: 1 },
        Likes: [{ id: 1 }],
      },
    ]);

    const res = await GET();
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.blogs).toHaveLength(1);
    expect(json.blogs[0]).toEqual(
      expect.objectContaining({
        id: 1,
        title: "Test Blog",
        SEO_Title: "SEO Title",
        slug: "test-blog",
        image: "http://img.test/1.jpg",
        image_alt: "alt text",
        categories: [
          { name: "Tech", slug: "tech" },
          { name: "News", slug: "news" },
        ],
        comments: 1,
        likes: 1,
      })
    );
  });

  it("returns empty blogs array when no published blogs exist", async () => {
    mockPrisma.blogs.findMany.mockResolvedValue([]);

    const res = await GET();
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.blogs).toEqual([]);
  });

  it("queries with correct where clause (Published, no QR code key)", async () => {
    mockPrisma.blogs.findMany.mockResolvedValue([]);

    await GET();

    expect(mockPrisma.blogs.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "Published" },
        include: expect.objectContaining({
          _count: {
            select: {
              publicComments: { where: { status: "APPROVED", parentId: null } },
            },
          },
        }),
      })
    );
  });

  it("keeps active QR articles out of the public API and restores Published articles after expiry", async () => {
    const base = {
      SEO_Title: "SEO",
      image_URL: "image.jpg",
      image_alt: "alt",
      created_at: "2025-01-01",
      status: "Published",
      views_count: 0,
      content: "public article body",
      author: "Author",
      SEO_description: "description",
      BlogCategories: [],
      Comments: [],
      _count: { publicComments: 0 },
      Likes: [],
    };
    mockPrisma.blogs.findMany.mockResolvedValue([
      {
        ...base,
        id: 1,
        title: "Ordinary article",
        slug: "ordinary-article",
        QrCode_key: null,
        QrCode_expiryDays: null,
      },
      {
        ...base,
        id: 2,
        title: "Expired QR article",
        slug: "expired-qr-article",
        QrCode_key: "expired-key",
        QrCode_expiryDays: "2000-01-01T00:00:00.000Z",
      },
      {
        ...base,
        id: 3,
        title: "Active QR article",
        slug: "active-qr-article",
        QrCode_key: "active-key",
        QrCode_expiryDays: "2099-12-31T23:59:59.000Z",
      },
    ]);

    const response = await GET();
    const json = await response.json();

    expect(json.blogs.map((blog: { slug: string }) => blog.slug)).toEqual([
      "ordinary-article",
      "expired-qr-article",
    ]);
  });

  it("returns 500 on prisma error", async () => {
    mockPrisma.blogs.findMany.mockRejectedValue(new Error("DB error"));

    const res = await GET();
    expect(res.status).toBe(500);

    const json = await res.json();
    expect(json.error).toBeDefined();
  });
});
