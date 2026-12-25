import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    blogs: { findUnique: vi.fn() },
    media: { findMany: vi.fn() },
  },
}));
vi.mock("@prisma/client", () => ({
  PrismaClient: vi.fn().mockImplementation(function () {
    return mockPrisma;
  }),
}));

import { GET } from "../route";

const mockBlogData = {
  id: 1,
  title: "Blog by Slug",
  SEO_Title: "SEO",
  slug: "blog-by-slug",
  created_at: "2025-01-01",
  status: "Published",
  views_count: 50,
  content: "content here",
  author: "Writer",
  SEO_description: "desc",
  image_URL: "img.jpg",
  image_alt: "alt",
  QrCode_key: null,
  QrCode_expiryDays: null,
  BlogCategories: [{ Categories: { id: 1, name: "Tech", slug: "tech" } }],
  Comments: [{ id: 1, content: "Legacy comment must stay hidden", created_at: "2025-01-02" }],
  _count: { publicComments: 2 },
  publicComments: [
    {
      id: 7,
      body: "Approved comment",
      publishedAt: new Date("2025-01-03T12:00:00.000Z"),
      parentId: null,
    },
  ],
  Likes: [{ id: 1 }, { id: 2 }],
  BlogFAQs: [{ id: 1, question: "Q1?", answer: "A1", order: 1 }],
};

describe("GET /api/blogs/[slug]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns blog by slug with approved comments and related data", async () => {
    mockPrisma.blogs.findUnique.mockResolvedValue(mockBlogData);
    mockPrisma.media.findMany.mockResolvedValue([
      { id: 1, media_type: "video", media_URL: "http://v.test/1.mp4", media_alt: "vid" },
    ]);

    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ slug: "blog-by-slug" }),
    });
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.blog.title).toBe("Blog by Slug");
    expect(json.blog.slug).toBe("blog-by-slug");
    expect(json.blog).not.toHaveProperty("QrCode_key");
    expect(json.categories).toHaveLength(1);
    expect(json.comments).toHaveLength(1);
    expect(json.comments[0].content).toBe("Approved comment");
    expect(json.comments_count).toBe(2);
    expect(JSON.stringify(json)).not.toContain("Legacy comment must stay hidden");
    expect(json.likes).toBe(2);
    expect(json.media).toHaveLength(1);
    expect(json.faqs).toHaveLength(1);
    expect(json.faqs[0].question).toBe("Q1?");
  });

  it("returns 404 when blog not found", async () => {
    mockPrisma.blogs.findUnique.mockResolvedValue(null);

    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ slug: "nonexistent" }),
    });
    expect(res.status).toBe(404);

    const json = await res.json();
    expect(json.message).toContain("یافت نشد");
  });

  it("keeps an unpublished article private when it has no QR key", async () => {
    mockPrisma.blogs.findUnique.mockResolvedValue({
      ...mockBlogData,
      status: "Draft",
      content: "Draft-only body",
      QrCode_key: null,
    });

    const response = await GET(new Request("http://localhost/api/blogs/blog-by-slug"), {
      params: Promise.resolve({ slug: "blog-by-slug" }),
    });

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("Draft-only body");
    expect(mockPrisma.media.findMany).not.toHaveBeenCalled();
  });

  it.each([
    "http://localhost/api/blogs/blog-by-slug",
    "http://localhost/api/blogs/blog-by-slug?key=wrong-key",
  ])("keeps a QR-only blog private for an invalid key request (%s)", async (url) => {
    mockPrisma.blogs.findUnique.mockResolvedValue({
      ...mockBlogData,
      content: "Private article body",
      QrCode_key: "private-key",
    });

    const response = await GET(new Request(url), {
      params: Promise.resolve({ slug: "blog-by-slug" }),
    });

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("Private article body");
    expect(mockPrisma.media.findMany).not.toHaveBeenCalled();
  });

  it("returns QR-only blog data only for a matching unexpired key without echoing the key", async () => {
    const key = "private-key";
    mockPrisma.blogs.findUnique.mockResolvedValue({
      ...mockBlogData,
      content: "Private article body",
      QrCode_key: key,
      QrCode_expiryDays: new Date(Date.now() + 60_000).toISOString(),
    });
    mockPrisma.media.findMany.mockResolvedValue([]);

    const response = await GET(new Request(`http://localhost/api/blogs/blog-by-slug?key=${key}`), {
      params: Promise.resolve({ slug: "blog-by-slug" }),
    });

    expect(response.status).toBe(200);
    const responseText = await response.text();
    expect(responseText).toContain("Private article body");
    expect(responseText).not.toContain(key);
  });

  it("returns an unpublished QR article for its matching no-expiry key", async () => {
    const key = "draft-private-key";
    mockPrisma.blogs.findUnique.mockResolvedValue({
      ...mockBlogData,
      status: "Draft",
      content: "Draft QR article body",
      QrCode_key: key,
      QrCode_expiryDays: null,
    });
    mockPrisma.media.findMany.mockResolvedValue([]);

    const response = await GET(new Request(`http://localhost/api/blogs/blog-by-slug?key=${key}`), {
      params: Promise.resolve({ slug: "blog-by-slug" }),
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Draft QR article body");
    expect(mockPrisma.blogs.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { slug: "blog-by-slug" } })
    );
  });

  it("restores anonymous access for a Published article after QR expiry", async () => {
    mockPrisma.blogs.findUnique.mockResolvedValue({
      ...mockBlogData,
      status: "Published",
      content: "Published again after QR expiry",
      QrCode_key: "expired-key",
      QrCode_expiryDays: new Date(Date.now() - 60_000).toISOString(),
    });

    const response = await GET(new Request("http://localhost/api/blogs/blog-by-slug"), {
      params: Promise.resolve({ slug: "blog-by-slug" }),
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.blog.content).toContain("Published again after QR expiry");
    expect(body.comments).toEqual([
      {
        id: 7,
        content: "Approved comment",
        created_at: "2025-01-03T12:00:00.000Z",
      },
    ]);
    expect(body.comments_count).toBe(2);
    expect(JSON.stringify(body)).not.toContain("expired-key");
  });

  it("keeps a Draft article private after its QR key expires", async () => {
    mockPrisma.blogs.findUnique.mockResolvedValue({
      ...mockBlogData,
      status: "Draft",
      content: "Draft must remain private after QR expiry",
      QrCode_key: "expired-key",
      QrCode_expiryDays: new Date(Date.now() - 60_000).toISOString(),
    });

    const response = await GET(
      new Request("http://localhost/api/blogs/blog-by-slug?key=expired-key"),
      { params: Promise.resolve({ slug: "blog-by-slug" }) }
    );

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("Draft must remain private after QR expiry");
    expect(mockPrisma.media.findMany).not.toHaveBeenCalled();
  });

  it("queries by exact slug so QR access can evaluate unpublished articles", async () => {
    mockPrisma.blogs.findUnique.mockResolvedValue(null);

    await GET(new Request("http://localhost"), { params: Promise.resolve({ slug: "my-slug" }) });

    expect(mockPrisma.blogs.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { slug: "my-slug" },
        include: expect.objectContaining({
          publicComments: expect.objectContaining({
            where: { status: "APPROVED", parentId: null },
          }),
          _count: {
            select: {
              publicComments: { where: { status: "APPROVED", parentId: null } },
            },
          },
        }),
      })
    );
  });

  it("returns 500 on prisma error", async () => {
    mockPrisma.blogs.findUnique.mockRejectedValue(new Error("DB error"));

    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ slug: "test" }),
    });
    expect(res.status).toBe(500);

    const json = await res.json();
    expect(json.message).toContain("خطای داخلی");
  });
});
