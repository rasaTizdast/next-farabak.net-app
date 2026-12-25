/** Production builds validate catalog routes with a placeholder and render actual slugs on request. */
export const CATALOG_BUILD_PLACEHOLDER = "__catalog_build_placeholder__";

export async function getCatalogStaticParams() {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.ADMIN_E2E_STATIC_CATALOG_PARAMS === "1"
  ) {
    return {
      categories: [{ category: CATALOG_BUILD_PLACEHOLDER }],
      subcategories: [
        { category: CATALOG_BUILD_PLACEHOLDER, subcategory: CATALOG_BUILD_PLACEHOLDER },
      ],
      products: [
        {
          category: CATALOG_BUILD_PLACEHOLDER,
          subcategory: CATALOG_BUILD_PLACEHOLDER,
          product: CATALOG_BUILD_PLACEHOLDER,
        },
      ],
    };
  }

  const { getSitemapUrls } = await import("./sitemap");
  const { urls } = await getSitemapUrls();
  const categories: { category: string }[] = [];
  const subcategories: { category: string; subcategory: string }[] = [];
  const products: { category: string; subcategory: string; product: string }[] = [];

  for (const url of new Set(urls)) {
    let segments: string[];
    try {
      const parsed = new URL(url);
      if (
        parsed.origin !== "https://farabak.net" ||
        !parsed.pathname.startsWith("/products/") ||
        parsed.search ||
        parsed.hash
      )
        continue;
      segments = parsed.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    } catch {
      // An invalid stored URL must not prevent unrelated public products from building.
      continue;
    }
    const [root, category, subcategory, product, extra] = segments;
    if (root !== "products" || !category || category === "page" || extra) continue;
    if (!subcategory) categories.push({ category });
    else if (!product) subcategories.push({ category, subcategory });
    else products.push({ category, subcategory, product });
  }

  return { categories, subcategories, products };
}
