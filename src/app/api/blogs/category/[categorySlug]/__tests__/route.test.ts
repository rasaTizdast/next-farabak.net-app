import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    blogs: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { GET } from "../route";

describe("GET /api/blogs/category/[categorySlug]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns formatted blogs for a category slug", async () => {
    mockPrisma.blogs.findMany.mockResolvedValue([
      {
        id: 1,
        title: "Blog in Tech",
        SEO_Title: "Tech SEO",
        slug: "blog-in-tech",
        image_URL: "img.jpg",
        image_alt: "alt",
        created_at: "2025-01-01",
        status: "Published",
        views_count: 50,
        content: "content",
        author: "Author",
        SEO_description: "desc",
        BlogCategories: [{ Categories: { name: "Tech", slug: "tech" } }],
        Comments: [{ id: 1 }, { id: 2 }],
        _count: { publicComments: 1 },
        Likes: [{ id: 1 }, { id: 2 }],
      },
    ]);

    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ categorySlug: "tech" }),
    });
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.blogs).toHaveLength(1);
    expect(json.blogs[0]).toEqual(
      expect.objectContaining({
        id: 1,
        title: "Blog in Tech",
        slug: "blog-in-tech",
        image: "img.jpg",
        categories: [{ name: "Tech", slug: "tech" }],
        comments: 1,
        likes: 2,
      })
    );
  });

  it("returns empty blogs when no blogs match category", async () => {
    mockPrisma.blogs.findMany.mockResolvedValue([]);

    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ categorySlug: "nonexistent" }),
    });
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.blogs).toEqual([]);
  });

  it("queries with correct category slug filter", async () => {
    mockPrisma.blogs.findMany.mockResolvedValue([]);

    await GET(new Request("http://localhost"), {
      params: Promise.resolve({ categorySlug: "programming" }),
    });

    expect(mockPrisma.blogs.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "Published",
          BlogCategories: {
            some: { Categories: { slug: "programming" } },
          },
        }),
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

  it("restores an expired Published QR article to its public category feed", async () => {
    const base = {
      SEO_Title: "SEO",
      image_URL: "image.jpg",
      image_alt: "alt",
      created_at: "2025-01-01",
      status: "Published",
      views_count: 0,
      content: "body",
      author: "Author",
      SEO_description: "description",
      BlogCategories: [{ Categories: { name: "Tech", slug: "tech" } }],
      _count: { publicComments: 0 },
      Likes: [],
    };
    mockPrisma.blogs.findMany.mockResolvedValue([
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

    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ categorySlug: "tech" }),
    });
    const json = await response.json();

    expect(json.blogs.map((blog: { slug: string }) => blog.slug)).toEqual(["expired-qr-article"]);
  });

  it("returns 500 on prisma error", async () => {
    mockPrisma.blogs.findMany.mockRejectedValue(new Error("DB error"));

    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ categorySlug: "tech" }),
    });
    expect(res.status).toBe(500);

    const json = await res.json();
    expect(json.error).toBeDefined();
  });
});
