import { MetadataRoute } from "next";
import { headers } from "next/headers";

import { getSitemapUrls } from "@/lib/data/sitemap";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // The Liara build container cannot reach the app's private database network.
  // Request headers keep this metadata route out of build-time prerendering.
  if (process.env.NODE_ENV !== "test") await headers();

  try {
    // Fetch all URLs from the data layer (same enhanced list as /api/sitemap)
    const { urls } = await getSitemapUrls();

    // Map all URLs to the sitemap format
    const sitemapEntries: MetadataRoute.Sitemap = urls.map((url: string) => ({
      url: url,
      changeFrequency: url.includes("/support/blog/") ? "weekly" : "daily",
      priority: getPriority(url),
    }));

    return sitemapEntries;
  } catch (error) {
    console.error("Error generating sitemap:", error);

    // Fallback to minimal sitemap if the API fails
    return [
      {
        url: "https://farabak.net",
        changeFrequency: "daily",
        priority: 1.0,
      },
      {
        url: "https://farabak.net/products",
        changeFrequency: "daily",
        priority: 0.9,
      },
      {
        url: "https://farabak.net/support",
        changeFrequency: "weekly",
        priority: 0.8,
      },
      {
        url: "https://farabak.net/product-finder",
        changeFrequency: "monthly",
        priority: 0.6,
      },
      {
        url: "https://farabak.net/support/tools",
        changeFrequency: "weekly",
        priority: 0.7,
      },
      ...["cctv-storage", "xray-fit", "meeting-room"].map((tool) => ({
        url: `https://farabak.net/support/tools/${tool}`,
        changeFrequency: "monthly" as const,
        priority: 0.6,
      })),
      {
        url: "https://farabak.net/about-us",
        changeFrequency: "monthly",
        priority: 0.7,
      },
      {
        url: "https://farabak.net/contact-us",
        changeFrequency: "monthly",
        priority: 0.7,
      },
      {
        url: "https://farabak.net/privacy",
        changeFrequency: "yearly",
        priority: 0.3,
      },
    ];
  }
}

// Helper function to determine priority based on URL pattern
function getPriority(url: string): number {
  if (url === "https://farabak.net") {
    return 1.0; // Homepage
  } else if (url === "https://farabak.net/products") {
    return 0.9; // Main product page
  } else if (url.match(/\/products\/[^\/]+$/)) {
    return 0.8; // Category pages
  } else if (url.match(/\/products\/[^\/]+\/[^\/]+$/)) {
    return 0.7; // Subcategory pages
  } else if (url.match(/\/products\/[^\/]+\/[^\/]+\/[^\/]+$/)) {
    return 0.6; // Individual product pages
  } else if (url === "https://farabak.net/support/tools") {
    return 0.7; // Support tools index
  } else if (url.includes("/support/tools/")) {
    return 0.6; // Interactive support tools
  } else if (url.includes("/support/blog/")) {
    return 0.7; // Blog posts
  } else if (url.includes("/about-us/projects/")) {
    return 0.6; // Project pages
  } else {
    return 0.5; // Default for other pages
  }
}
