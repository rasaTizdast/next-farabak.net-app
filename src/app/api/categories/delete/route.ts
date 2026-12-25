import type { Prisma } from "@prisma/client";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { prisma } from "@/lib/prisma";

type DeleteResult = {
  status: 200 | 404 | 409;
  message: string;
};

function parseId(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function productReferenceFilters(categoryContentIds: number[], categoryId?: number) {
  return [
    ...(categoryId ? [{ CategoryId: categoryId }] : []),
    ...categoryContentIds.map((id) => ({ CategoryContentId: { contains: String(id) } })),
  ];
}

async function findLinkedProduct(
  tx: Prisma.TransactionClient,
  categoryContentIds: number[],
  categoryId?: number
) {
  const filters = productReferenceFilters(categoryContentIds, categoryId);
  const candidates = await tx.product.findMany({
    where: { OR: filters },
    select: { ProductId: true, CategoryId: true, CategoryContentId: true },
  });
  const targetIds = new Set(categoryContentIds);

  return candidates.find((product) => {
    if (categoryId !== undefined && product.CategoryId === categoryId) return true;
    if (!product.CategoryContentId) return false;

    return product.CategoryContentId.split(",").some((value) => {
      const id = Number(value.trim());
      return Number.isSafeInteger(id) && targetIds.has(id);
    });
  });
}

async function deleteCategory(categoryId: number): Promise<DeleteResult> {
  return prisma.$transaction(async (tx) => {
    const category = await tx.category.findUnique({
      where: { CategoryID: categoryId },
      select: {
        CategoryID: true,
        CategoryContent: { select: { CategoryContentId: true } },
      },
    });

    if (!category) return { status: 404, message: "Category not found." };

    const contentIds = category.CategoryContent.map((item) => item.CategoryContentId);
    const linkedProduct = await findLinkedProduct(tx, contentIds, categoryId);

    if (linkedProduct) {
      return {
        status: 409,
        message: "This category is assigned to products. Reassign them before deleting it.",
      };
    }

    // Delete only category-owned records. Product data and its related records are never removed here.
    await tx.categoryContent.deleteMany({ where: { CategoryID: categoryId } });
    await tx.category.delete({ where: { CategoryID: categoryId } });
    return { status: 200, message: "Category deleted successfully." };
  });
}

async function deleteSubcategory(subCategoryId: number): Promise<DeleteResult> {
  return prisma.$transaction(async (tx) => {
    const subcategory = await tx.categoryContent.findUnique({
      where: { CategoryContentId: subCategoryId },
      select: { CategoryContentId: true },
    });

    if (!subcategory) return { status: 404, message: "Subcategory not found." };

    const linkedProduct = await findLinkedProduct(tx, [subCategoryId]);

    if (linkedProduct) {
      return {
        status: 409,
        message: "This subcategory is assigned to products. Reassign them before deleting it.",
      };
    }

    // SEO_CategoryContent is removed by its database cascade when this owned subcategory is deleted.
    await tx.categoryContent.delete({ where: { CategoryContentId: subCategoryId } });
    return { status: 200, message: "Subcategory deleted successfully." };
  });
}

export async function DELETE(request: Request) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  if (auth.role !== "Admin") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ message: "Invalid deletion request." }, { status: 400 });
    }

    const { categoryId: rawCategoryId, subCategoryId: rawSubcategoryId } = body as {
      categoryId?: unknown;
      subCategoryId?: unknown;
    };
    const hasCategoryId = rawCategoryId !== undefined;
    const hasSubcategoryId = rawSubcategoryId !== undefined;

    if (hasCategoryId === hasSubcategoryId) {
      return NextResponse.json(
        { message: "Provide exactly one categoryId or subCategoryId." },
        { status: 400 }
      );
    }

    const id = parseId(hasCategoryId ? rawCategoryId : rawSubcategoryId);
    if (!id) {
      return NextResponse.json({ message: "The category ID is invalid." }, { status: 400 });
    }

    const result = hasCategoryId ? await deleteCategory(id) : await deleteSubcategory(id);
    if (result.status !== 200) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }

    revalidateTag(TAGS.categories, { expire: 0 });
    revalidateTag(TAGS.sitemap, { expire: 0 });
    return NextResponse.json({ message: result.message });
  } catch {
    return NextResponse.json({ message: "Unable to delete the category." }, { status: 500 });
  }
}
