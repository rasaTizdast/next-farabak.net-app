import { S3 } from "aws-sdk";
import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { productImageOwnerPrefix, sanitizeLegacyProductMediaSlug } from "@/lib/s3/productImageKeys";

import { localStorageOptions } from "./localStorageOptions";

const s3 = new S3({
  ...localStorageOptions(),
  accessKeyId: process.env.LIARA_ACCESS_KEY,
  secretAccessKey: process.env.LIARA_SECRET_KEY,
  endpoint: process.env.LIARA_ENDPOINT,
});

function sanitizeSegment(value: string) {
  return value
    .trim()
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
}

export async function createVideoUploadUrl(
  request: Request,
  parentPath: string,
  nestedPath?: string,
  options: { productScoped?: boolean } = {}
) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json(
      { error: "Video uploads require JSON metadata and direct S3 upload" },
      { status: 415 }
    );
  }

  const body = (await request.json()) as {
    slug?: unknown;
    productId?: unknown;
    fileName?: unknown;
    contentType?: unknown;
  };

  if (typeof body.fileName !== "string" || typeof body.contentType !== "string") {
    return NextResponse.json({ error: "fileName and contentType are required" }, { status: 400 });
  }

  const fileName = sanitizeSegment(body.fileName);
  if (!fileName || !body.contentType.startsWith("video/")) {
    return NextResponse.json({ error: "Invalid video upload metadata" }, { status: 400 });
  }

  let key: string;
  if (options.productScoped && body.productId !== undefined) {
    const productId = Number(body.productId);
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

    key = `${productImageOwnerPrefix(productId)}${nestedPath ? `${nestedPath}/` : ""}${fileName}`;
  } else {
    if (typeof body.slug !== "string") {
      return NextResponse.json(
        { error: options.productScoped ? "productId or slug is required" : "slug is required" },
        { status: 400 }
      );
    }

    const slug = options.productScoped
      ? sanitizeLegacyProductMediaSlug(body.slug)
      : sanitizeSegment(body.slug);
    if (!slug || (options.productScoped && slug === "_products")) {
      return NextResponse.json({ error: "Invalid video upload metadata" }, { status: 400 });
    }

    if (options.productScoped) {
      const matchingProducts = await prisma.product.findMany({
        where: { Slug: body.slug },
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
    }

    key = [parentPath, slug, nestedPath, fileName].filter(Boolean).join("/");
  }
  const uploadUrl = await s3.getSignedUrlPromise("putObject", {
    Bucket: process.env.LIARA_BUCKET_NAME,
    Key: key,
    ContentType: body.contentType,
    Expires: 15 * 60,
  });

  return NextResponse.json({ uploadUrl, url: key });
}
