// app/api/blogs/categories/route.ts
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const categories = await prisma.categories.findMany();
    return NextResponse.json(categories);
  } catch (error) {
    console.error("Error fetching categories:", error);
    return NextResponse.json({ error: "خطا در دریافت دسته‌بندی‌ها" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== "Admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const slug =
      typeof body.slug === "string"
        ? body.slug.trim()
        : name
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, "")
            .replace(/\s+/g, "-");
    if (!name || name.length > 100 || !/^[a-z0-9_-]{1,100}$/.test(slug)) {
      return NextResponse.json(
        { error: "نام و شناسه انگلیسی معتبر دسته‌بندی الزامی است" },
        { status: 400 }
      );
    }

    const newCategory = await prisma.categories.create({
      data: { name, slug },
    });

    revalidateTag(TAGS.blogs, "max");
    revalidateTag(TAGS.sitemap, "max");
    return NextResponse.json(newCategory);
  } catch (error) {
    console.error("Error creating category:", error);
    if ((error as any).code === "P2002") {
      return NextResponse.json({ error: "این دسته‌بندی قبلاً وجود دارد" }, { status: 400 });
    }
    return NextResponse.json({ error: "خطا در ایجاد دسته‌بندی" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== "Admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const { id, force } = await request.json();

    // Check if category is used in any blog post
    const blogsWithCategory = await prisma.blogCategories.findMany({
      where: { category_id: Number(id) },
      include: { Blogs: { select: { title: true, id: true } } },
    });

    if (blogsWithCategory.length > 0) {
      // If not forced and category is in use
      if (!force) {
        return NextResponse.json(
          {
            error: "امکان حذف دسته‌بندی که در مقالات استفاده شده است وجود ندارد",
            blogs: blogsWithCategory.map((bc) => ({
              id: bc.Blogs.id,
              title: bc.Blogs.title,
            })),
          },
          { status: 400 }
        );
      }

      // If forced, delete associated blogs and then the category
      await prisma.$transaction(async (tx) => {
        // Delete blog categories first
        await tx.blogCategories.deleteMany({
          where: { category_id: Number(id) },
        });

        // Delete associated blogs
        await tx.blogs.deleteMany({
          where: {
            id: {
              in: blogsWithCategory.map((bc) => bc.Blogs.id),
            },
          },
        });

        // Delete the category
        await tx.categories.delete({
          where: { id: Number(id) },
        });
      });

      revalidateTag(TAGS.blogs, { expire: 0 });
      revalidateTag(TAGS.sitemap, { expire: 0 });
      return NextResponse.json({
        message: "دسته‌بندی و مقالات مرتبط با آن حذف شدند",
        deletedBlogs: blogsWithCategory.length,
      });
    }

    // If no blogs are using the category, proceed with normal deletion
    const deletedCategory = await prisma.categories.delete({
      where: { id: Number(id) },
    });

    revalidateTag(TAGS.blogs, { expire: 0 });
    revalidateTag(TAGS.sitemap, { expire: 0 });
    return NextResponse.json(deletedCategory);
  } catch (error) {
    console.error("[API] Delete category error:", error);
    if ((error as any).code === "P2025") {
      return NextResponse.json({ error: "دسته‌بندی مورد نظر یافت نشد" }, { status: 404 });
    }
    return NextResponse.json({ error: "خطا در حذف دسته‌بندی" }, { status: 500 });
  }
}
