import { cacheLife, cacheTag } from "next/cache";

import { prisma } from "@/lib/prisma";

import { isBlogQrAccessAllowed } from "./blog-qr-access";
import { buildProductSitemapUrls } from "./sitemap-utils";
import { TAGS } from "./tags";

const staticUrls = [
  "https://farabak.net",
  "https://farabak.net/products",
  "https://farabak.net/support",
  "https://farabak.net/support/download-center",
  "https://farabak.net/support/blog",
  "https://farabak.net/support/faq",
  "https://farabak.net/support/warranty-tracking",
  "https://farabak.net/support/tools",
  "https://farabak.net/support/tools/cctv-storage",
  "https://farabak.net/support/tools/xray-fit",
  "https://farabak.net/support/tools/meeting-room",
  "https://farabak.net/product-finder",
  "https://farabak.net/about-us",
  "https://farabak.net/about-us/projects",
  "https://farabak.net/about-us/members",
  "https://farabak.net/about-us/activity",
  "https://farabak.net/contact-us",
  "https://farabak.net/privacy",
];

export interface SitemapResult {
  urls: string[];
}

async function querySitemapUrls(): Promise<SitemapResult> {
  const [products, categories, categoryContents, blogs, projects, members] = await Promise.all([
    prisma.product.findMany({
      where: { Available: true, OR: [{ QrCode_Key: null }, { QrCode_Key: "" }] },
      select: {
        Slug: true,
        CategoryContentId: true,
        Category: {
          select: {
            CategoryID: true,
          },
        },
      },
    }),

    prisma.category.findMany({
      where: { Available: true },
      select: { CategoryID: true, Slug: true },
    }),

    prisma.categoryContent.findMany({
      where: { Available: true },
      select: {
        CategoryContentId: true,
        Slug: true,
        CategoryID: true,
        Category: {
          select: {
            Slug: true,
          },
        },
      },
    }),

    prisma.blogs.findMany({
      where: { status: "Published" },
      select: {
        slug: true,
        status: true,
        QrCode_key: true,
        QrCode_expiryDays: true,
        BlogCategories: {
          select: {
            Categories: {
              select: {
                slug: true,
              },
            },
          },
        },
      },
    }),

    prisma.projects.findMany({
      where: { IsActive: true },
      select: { Slug: true },
    }),

    prisma.members.findMany({
      select: { Slug: true },
    }),
  ]);

  const productUrls = buildProductSitemapUrls(products, categories, categoryContents);

  const availableCategoryIds = new Set(categories.map((category) => category.CategoryID));
  const categoriesWithProducts = new Set<number>();
  const subcategoriesWithProducts = new Set<string>();

  for (const product of products) {
    const categoryId = product.Category?.CategoryID;
    if (categoryId === undefined || !availableCategoryIds.has(categoryId)) continue;

    categoriesWithProducts.add(categoryId);
    for (const rawId of product.CategoryContentId?.split(",") ?? []) {
      subcategoriesWithProducts.add(`${categoryId}:${rawId}`);
    }
  }

  const categoryUrls = categories.flatMap((category) => {
    const slug = category.Slug?.trim();
    if (!slug || !categoriesWithProducts.has(category.CategoryID)) return [];
    return [`https://farabak.net/products/${slug}`];
  });

  const subcategoryUrls = categoryContents.reduce<string[]>((acc, content) => {
    const categorySlug = content.Category?.Slug?.trim();
    const slug = content.Slug?.trim();
    if (
      categorySlug &&
      slug &&
      content.CategoryID !== null &&
      availableCategoryIds.has(content.CategoryID) &&
      subcategoriesWithProducts.has(`${content.CategoryID}:${content.CategoryContentId}`)
    ) {
      acc.push(`https://farabak.net/products/${categorySlug}/${slug}`);
    }
    return acc;
  }, []);

  const publiclyAccessibleBlogs = blogs.filter((blog) =>
    isBlogQrAccessAllowed({
      status: blog.status,
      qrCodeKey: blog.QrCode_key,
      qrCodeExpiry: blog.QrCode_expiryDays,
      suppliedKey: null,
    })
  );

  const blogUrls = publiclyAccessibleBlogs.flatMap((blog) => {
    if (blog.BlogCategories && blog.BlogCategories.length > 0) {
      return blog.BlogCategories.map(
        (blogCategory) =>
          `https://farabak.net/support/blog/${blogCategory.Categories.slug}/${blog.slug}`
      );
    }
    return [`https://farabak.net/support/blog/${blog.slug}`];
  });

  const blogCategorySlugs = new Set(
    publiclyAccessibleBlogs.flatMap((blog) =>
      blog.BlogCategories.flatMap(({ Categories: category }) =>
        category.slug?.trim() ? [category.slug.trim()] : []
      )
    )
  );
  const blogCategoryUrls = [...blogCategorySlugs].map(
    (slug) => `https://farabak.net/support/blog/${slug}`
  );

  const projectUrls = projects.map(
    (project) => `https://farabak.net/about-us/projects/${project.Slug}`
  );
  const memberUrls = members.flatMap((member) => {
    const slug = member.Slug?.trim();
    return slug ? [`https://farabak.net/about-us/members/${slug}`] : [];
  });

  return {
    urls: [
      ...staticUrls,
      ...productUrls,
      ...categoryUrls,
      ...subcategoryUrls,
      ...blogUrls,
      ...blogCategoryUrls,
      ...projectUrls,
      ...memberUrls,
    ],
  };
}

export async function getSitemapUrls(): Promise<SitemapResult> {
  "use cache";
  cacheTag(TAGS.sitemap);
  cacheLife("minutes");

  return querySitemapUrls();
}
