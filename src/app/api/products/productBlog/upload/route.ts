// app/api/products/productBlog/upload/route.ts
import { S3 } from "aws-sdk";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { prisma } from "@/lib/prisma";
import { localStorageOptions } from "@/lib/s3/localStorageOptions";
import { productImageOwnerPrefix, sanitizeLegacyProductMediaSlug } from "@/lib/s3/productImageKeys";

const s3 = new S3({
  ...localStorageOptions(),
  accessKeyId: process.env.LIARA_ACCESS_KEY,
  secretAccessKey: process.env.LIARA_SECRET_KEY,
  endpoint: process.env.LIARA_ENDPOINT,
});

export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== "Admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const slugValue = formData.get("slug");
    const productIdValue = formData.get("productId");

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (file.size > 2 * 1024 * 1024) {
      return NextResponse.json({ error: "File size exceeds 2MB limit" }, { status: 400 });
    }

    let uploadPrefix: string;
    if (productIdValue !== null) {
      const productId = Number(productIdValue);
      if (!Number.isSafeInteger(productId) || productId < 1) {
        return NextResponse.json({ error: "A valid productId is required" }, { status: 400 });
      }

      const product = await prisma.product.findUnique({
        where: { ProductId: productId },
        select: { Slug: true },
      });
      if (!product) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 });
      }
      uploadPrefix = `${productImageOwnerPrefix(productId)}productBlog/`;
    } else {
      if (typeof slugValue !== "string" || !slugValue) {
        return NextResponse.json({ error: "Blog slug is required" }, { status: 400 });
      }

      const legacySlug = sanitizeLegacyProductMediaSlug(slugValue);
      if (!legacySlug || legacySlug === "_products") {
        return NextResponse.json(
          { error: "A valid productId is required for this slug" },
          { status: 409 }
        );
      }

      const matchingProducts = await prisma.product.findMany({
        where: { Slug: slugValue },
        select: { ProductId: true },
        take: 2,
      });
      if (matchingProducts.length === 0) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 });
      }
      if (matchingProducts.length > 1) {
        return NextResponse.json(
          { error: "A productId is required when the product slug is shared" },
          { status: 409 }
        );
      }

      uploadPrefix = `productImages/${legacySlug}/productBlog/`;
    }

    // Sanitize filename and create unique name
    const originalName = file.name.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-.]/g, "");

    const key = `${uploadPrefix}${originalName}`;

    const buffer = Buffer.from(await file.arrayBuffer());

    await s3
      .putObject({
        Bucket: process.env.LIARA_BUCKET_NAME!,
        Key: key,
        Body: buffer,
        ContentType: file.type,
      })
      .promise();

    const url = key;

    revalidateTag(TAGS.products, "max");
    revalidateTag(TAGS.categories, "max");
    return NextResponse.json({ url });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: "Failed to upload file" }, { status: 500 });
  }
}
