import type { Metadata } from "next";
import { isValidElement, type ElementType, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getBlogBySlugMock } = vi.hoisted(() => ({
  getBlogBySlugMock: vi.fn(),
}));

vi.mock("@/lib/data/blogs", () => ({ getBlogBySlug: getBlogBySlugMock }));

import CommentSection from "@/components/comments/CommentSection";

import BlogPage, { generateMetadata } from "./page";

const articleData = {
  blog: {
    id: 1,
    title: "راهنمای انتخاب دستگاه ایکس ری",
    SEO_Title: "راهنمای انتخاب دستگاه ایکس ری",
    slug: "x-ray-luggage-scanner-selection-guide",
    created_at: "2026-11-01T08:00:00.000Z",
    status: "Published",
    views_count: 0,
    content: "متن مقاله",
    author: "فرابک",
    SEO_description: "راهنمای خرید دستگاه ایکس ری چمدانی",
    image_URL: "blog/x-ray-guide.webp",
    image_alt: "دستگاه ایکس ری چمدانی",
    QrCode_key: null,
    QrCode_expiryDays: null,
  },
  categories: [{ id: 1, name: "ایکس ری", slug: "x-ray" }],
  comments: [],
  likes: 0,
  media: [],
  faqs: [],
};

function containsElement(node: ReactNode, type: ElementType): boolean {
  if (Array.isArray(node)) return node.some((child) => containsElement(child, type));
  if (!isValidElement<{ children?: ReactNode }>(node)) return false;
  return node.type === type || containsElement(node.props.children, type);
}

type BlogPageProps = Parameters<typeof BlogPage>[0];

async function renderBlogPage(props: BlogPageProps) {
  const suspense = BlogPage(props);
  if (!isValidElement<{ children?: ReactNode }>(suspense)) {
    throw new Error("Blog page must defer its article content behind Suspense");
  }

  const contentNode = suspense.props.children;
  if (!isValidElement(contentNode)) {
    throw new Error("Blog page Suspense boundary must render the article content component");
  }
  const content = contentNode as ReactElement<Record<string, unknown>>;
  if (typeof content.type !== "function") {
    throw new Error("Blog page Suspense boundary must render the article content component");
  }

  const renderContent = content.type as (props: Record<string, unknown>) => Promise<ReactNode>;
  return renderContent(content.props);
}

describe("blog article metadata", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://farabak.net");
    getBlogBySlugMock.mockResolvedValue(articleData);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("loads metadata from the current article state", async () => {
    await generateMetadata({
      params: Promise.resolve({
        blogCategory: "x-ray",
        blog: "x-ray-luggage-scanner-selection-guide",
      }),
      searchParams: Promise.resolve({}),
    });

    expect(getBlogBySlugMock).toHaveBeenCalledWith("x-ray-luggage-scanner-selection-guide");
  });

  it("rejects a category slug that does not belong to the article", async () => {
    await expect(
      generateMetadata({
        params: Promise.resolve({
          blogCategory: "wrong-category",
          blog: "x-ray-luggage-scanner-selection-guide",
        }),
        searchParams: Promise.resolve({}),
      })
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("hides a Draft article unless it has an active QR key", async () => {
    getBlogBySlugMock.mockResolvedValue({
      ...articleData,
      blog: { ...articleData.blog, status: "Draft" },
    });

    await expect(
      renderBlogPage({
        params: Promise.resolve({
          blogCategory: "x-ray",
          blog: "x-ray-luggage-scanner-selection-guide",
        }),
        searchParams: Promise.resolve({}),
      })
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("allows a Draft article with its matching never-expiring QR key", async () => {
    getBlogBySlugMock.mockResolvedValue({
      ...articleData,
      blog: {
        ...articleData.blog,
        status: "Draft",
        QrCode_key: "draft-key",
        QrCode_expiryDays: "never",
      },
    });

    const page = await renderBlogPage({
      params: Promise.resolve({
        blogCategory: "x-ray",
        blog: "x-ray-luggage-scanner-selection-guide",
      }),
      searchParams: Promise.resolve({ key: "draft-key" }),
    });

    expect(page).toBeTruthy();
  });

  it("rejects malformed QR expiry values instead of treating them as unlimited", async () => {
    getBlogBySlugMock.mockResolvedValue({
      ...articleData,
      blog: {
        ...articleData.blog,
        QrCode_key: "draft-key",
        QrCode_expiryDays: "invalid-expiry",
      },
    });

    await expect(
      renderBlogPage({
        params: Promise.resolve({
          blogCategory: "x-ray",
          blog: "x-ray-luggage-scanner-selection-guide",
        }),
        searchParams: Promise.resolve({ key: "draft-key" }),
      })
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("restores anonymous access for a Published article after QR expiry", async () => {
    getBlogBySlugMock.mockResolvedValue({
      ...articleData,
      blog: {
        ...articleData.blog,
        status: "Published",
        QrCode_key: "expired-key",
        QrCode_expiryDays: new Date(Date.now() - 60_000).toISOString(),
      },
    });

    const page = await renderBlogPage({
      params: Promise.resolve({
        blogCategory: "x-ray",
        blog: "x-ray-luggage-scanner-selection-guide",
      }),
      searchParams: Promise.resolve({}),
    });

    expect(page).toBeTruthy();
    expect(containsElement(page, CommentSection)).toBe(true);
  });

  it("keeps a Draft inaccessible when its QR key has expired", async () => {
    getBlogBySlugMock.mockResolvedValue({
      ...articleData,
      blog: {
        ...articleData.blog,
        status: "Draft",
        QrCode_key: "expired-key",
        QrCode_expiryDays: new Date(Date.now() - 60_000).toISOString(),
      },
    });

    await expect(
      renderBlogPage({
        params: Promise.resolve({
          blogCategory: "x-ray",
          blog: "x-ray-luggage-scanner-selection-guide",
        }),
        searchParams: Promise.resolve({ key: "expired-key" }),
      })
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("shows comments on a published article whose QR key is empty", async () => {
    getBlogBySlugMock.mockResolvedValue({
      ...articleData,
      blog: { ...articleData.blog, QrCode_key: "" },
    });

    const page = await renderBlogPage({
      params: Promise.resolve({
        blogCategory: "x-ray",
        blog: "x-ray-luggage-scanner-selection-guide",
      }),
      searchParams: Promise.resolve({}),
    });

    expect(containsElement(page, CommentSection)).toBe(true);
  });

  it("uses route-specific Open Graph and Twitter metadata", async () => {
    const metadata = await generateMetadata({
      params: Promise.resolve({
        blogCategory: "x-ray",
        blog: "x-ray-luggage-scanner-selection-guide",
      }),
      searchParams: Promise.resolve({}),
    });

    expect((metadata as Metadata).openGraph).toMatchObject({
      title: "راهنمای انتخاب دستگاه ایکس ری",
      url: "https://farabak.net/support/blog/x-ray/x-ray-luggage-scanner-selection-guide",
    });
    expect((metadata as Metadata).twitter).toMatchObject({
      title: "راهنمای انتخاب دستگاه ایکس ری",
    });
  });
});
