import { S3 } from "aws-sdk";
import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { localStorageOptions } from "@/lib/s3/localStorageOptions";
import {
  PRODUCT_IMAGES_FOLDER,
  productImageObjectKey,
  sanitizeProductImageSlug,
} from "@/lib/s3/productImageKeys";

/**
 * @swagger
 * /api/s3/upload:
 *   post:
 *     summary: Generate a presigned URL for uploading files to S3.
 *     description: This endpoint generates a presigned URL for uploading files to S3. It validates the required parameters and sanitizes the folder name.
 *     tags:
 *       - S3
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - type
 *               - folderName
 *               - contentType
 *             properties:
 *               type:
 *                 type: string
 *                 description: The type of the upload, e.g., "productImage", "overviewDetails", or "categoryBanner".
 *                 enum: [productImage, overviewDetails, categoryBanner]
 *               folderName:
 *                 type: string
 *                 description: The name of the folder where the file will be uploaded.
 *               contentType:
 *                 type: string
 *                 description: The MIME type of the file being uploaded.
 *               imageType:
 *                 type: string
 *                 description: Specifies the type of image if `type` is "productImage". Possible values are "banner" or "mini".
 *               categorySlug:
 *                 type: string
 *                 description: Required when `type` is "categoryBanner". The slug of the category.
 *               subcategorySlug:
 *                 type: string
 *                 description: Optional when `type` is "categoryBanner". The slug of the subcategory.
 *     responses:
 *       200:
 *         description: Successfully generated the presigned upload URL.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 uploadUrl:
 *                   type: string
 *                   description: The presigned URL for uploading the file.
 *                 key:
 *                   type: string
 *                   description: The sanitized key of the uploaded file, excluding the parent folder.
 *       400:
 *         description: Bad request. Missing or invalid parameters.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *                   description: The error message.
 *       500:
 *         description: Internal server error. Failed to generate the upload URL.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *                   description: The error message.
 */

// Initialize S3 client
const s3 = new S3({
  ...localStorageOptions(),
  accessKeyId: process.env.LIARA_ACCESS_KEY,
  secretAccessKey: process.env.LIARA_SECRET_KEY,
  endpoint: process.env.LIARA_ENDPOINT,
});

const sanitize = (value: string) =>
  value
    .trim()
    .replace(/[^a-zA-Z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");

export async function POST(request: Request) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    if (auth.role !== "Admin") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { type, folderName, contentType, imageType, categorySlug, subcategorySlug, productId } =
      await request.json();

    // Validate the required parameters
    if (!type || !contentType) {
      return NextResponse.json({ error: "Type and contentType are required" }, { status: 400 });
    }

    // Define the parent folder based on the type
    let parentFolder = "";
    let key = "";

    if (type === "productImage") {
      parentFolder = PRODUCT_IMAGES_FOLDER;
      const ownerProductId = Number(productId);
      if (!Number.isSafeInteger(ownerProductId) || ownerProductId < 1) {
        return NextResponse.json({ error: "A valid productId is required" }, { status: 400 });
      }

      if (imageType !== "banner" && imageType !== "mini") {
        return NextResponse.json({ error: "A valid imageType is required" }, { status: 400 });
      }

      const product = await prisma.product.findUnique({
        where: { ProductId: ownerProductId },
        select: { Slug: true },
      });
      if (!product?.Slug) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 });
      }

      if (!sanitizeProductImageSlug(product.Slug)) {
        return NextResponse.json(
          { error: "Product slug cannot be used for image storage" },
          { status: 400 }
        );
      }

      key = productImageObjectKey(ownerProductId, product.Slug, imageType, contentType);
    } else if (type === "overviewDetails") {
      parentFolder = "overview-details-images";
      const sanitizedFolderName = sanitize(folderName);
      key = `${parentFolder}/${sanitizedFolderName}.${contentType.split("/")[1]}`;
    } else if (type === "categoryBanner") {
      // Path: categoryBanners/category[/subcategory]/banner.ext for consistent foldering
      if (!categorySlug || typeof categorySlug !== "string") {
        return NextResponse.json(
          { error: "categorySlug is required for categoryBanner" },
          { status: 400 }
        );
      }

      const cat = sanitize(categorySlug);
      const sub = subcategorySlug ? sanitize(subcategorySlug) : null;
      const fileExt = contentType.split("/")[1];
      const fileName = "banner";
      parentFolder = "categoryBanners";
      key = sub
        ? `${parentFolder}/${cat}/${sub}/${fileName}.${fileExt}`
        : `${parentFolder}/${cat}/${fileName}.${fileExt}`;
    } else {
      return NextResponse.json({ error: "Invalid type provided" }, { status: 400 });
    }

    // Generate a presigned URL for uploading
    const uploadUrl = await s3.getSignedUrlPromise("putObject", {
      Bucket: process.env.LIARA_BUCKET_NAME,
      Key: key,
      ContentType: contentType,
    });

    // For productImage and overviewDetails we strip the first folder for consistency with existing clients.
    // For categoryBanner we also strip the parent folder for consistency, returning everything after the first slash.
    const responseKey = key.substring(key.indexOf("/") + 1);

    return NextResponse.json({ uploadUrl, key: responseKey });
  } catch (error) {
    return NextResponse.json(
      { error: `Failed to generate upload URL, ${error!}` },
      { status: 500 }
    );
  }
}
