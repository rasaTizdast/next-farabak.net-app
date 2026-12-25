import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { OG_IMAGE_PATH, SITE_URL } from "@/constants/meta";
import {
  CATALOG_BUILD_PLACEHOLDER,
  getCatalogStaticParams,
} from "@/lib/data/catalog-static-params";
import { getCategoryName, getProductsByCategory } from "@/lib/data/products";
import { getUsdToRialRate } from "@/lib/data/usd2rial";
import { createRouteMetadata } from "@/lib/seo/route-metadata";

import BreadcrumbWrapper from "../_components/BreadcrumbWrapper";
import CategoryPageWrapper from "../_components/CategoryPageWrapper";
import { BreadcrumbSkeleton } from "../_components/ProductListSkeletons";

export const instant = false;

export async function generateStaticParams() {
  return (await getCatalogStaticParams()).categories;
}

interface CategoryPageProps {
  params: Promise<{ category: string }>;
}

export const generateMetadata = async (props: CategoryPageProps): Promise<Metadata> => {
  const params = await props.params;
  const categoryName = params.category;

  if (categoryName === CATALOG_BUILD_PLACEHOLDER) {
    return { robots: { index: false, follow: false } };
  }

  const data = await getProductsByCategory(categoryName, { page: 1, limit: 30 });

  if (!data) notFound();

  const { seoDetails } = data;
  const canonicalUrl = `${SITE_URL}/products/${categoryName}`;
  const title = seoDetails?.SEO_Title || `محصولات دسته‌بندی ${categoryName}`;
  const description = seoDetails?.SEO_Description || `محصولات دسته‌بندی ${categoryName}`;
  return {
    ...createRouteMetadata({ title, description, path: canonicalUrl, image: OG_IMAGE_PATH }),
    title,
    description,
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      images: [OG_IMAGE_PATH],
    },
    alternates: {
      canonical: canonicalUrl,
    },
    robots: {
      index: true,
      follow: true,
    },
  };
};

export default async function CategoryPage(props: CategoryPageProps) {
  const params = await props.params;
  const categoryName = params.category;

  if (categoryName === CATALOG_BUILD_PLACEHOLDER) notFound();

  const currentPage = 1;
  const limit = 30;
  const [categoryData, categoryNameData, usdRateData] = await Promise.all([
    getProductsByCategory(categoryName, { page: currentPage, limit }),
    getCategoryName(categoryName).catch(() => null),
    getUsdToRialRate(),
  ]);
  if (!categoryData) notFound();

  const canonicalUrl = `${SITE_URL}/products/${categoryName}`;
  const breadcrumbs = ["/", "/products", `/products/${categoryName}`];

  return (
    <div dir="rtl">
      <Suspense fallback={<BreadcrumbSkeleton />}>
        <BreadcrumbWrapper breadcrumbs={breadcrumbs} />
      </Suspense>
      <CategoryPageWrapper
        categoryName={categoryName}
        categoryTitle={categoryNameData?.categoryName ?? categoryName}
        currentPage={currentPage}
        canonicalUrl={canonicalUrl}
        feed={categoryData}
        usdRate={usdRateData.rate}
      />
    </div>
  );
}
