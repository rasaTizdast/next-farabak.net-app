import { S3 } from "aws-sdk";
import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma"; // Adjust the import to your Prisma setup
import { localStorageOptions } from "@/lib/s3/localStorageOptions";
import {
  productImageOwnerPrefix,
  productImageStorageKey,
  sanitizeLegacyProductMediaSlug,
  sanitizeProductImageSlug,
} from "@/lib/s3/productImageKeys";

/**
 * @swagger
 * /api/s3/delete:
 *   delete:
 *     summary: Delete images from S3 bucket.
 *     description: |
 *       This endpoint deletes images from the S3 bucket based on the provided parameters.
 *       - If `type` is `productImages`, the endpoint can delete either:
 *         - All images in the product's folder if `productImageType` is not provided.
 *         - A specific image (`img1` or `img2`) if `productImageType` is provided.
 *       - If `type` is `overview-details-image`, a specific image is deleted using the provided `imageKey`.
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
 *               - productId
 *             properties:
 *               type:
 *                 type: string
 *                 description: The type of the image to delete, either "productImages" or "overview-details-image".
 *                 enum: [productImages, overview-details-image]
 *               productId:
 *                 type: number
 *                 description: The product ID to identify the folder for deletion.
 *               imageKey:
 *                 type: string
 *                 description: The key of the specific image to delete (required for `overview-details-image` type).
 *               productImageType:
 *                 type: string
 *                 description: |
 *                   Optional. The specific type of product image to delete, either "mini" or "banner".
 *                   - If provided, only deletes the image specified in the `img1` or `img2` field of the product.
 *                   - If not provided, deletes all images in the product's folder.
 *                 enum: [mini, banner]
 *     responses:
 *       200:
 *         description: Successfully deleted the image(s).
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   description: Success message.
 *                 deleteResponse:
 *                   type: object
 *                   description: Response from S3 about the deleted objects.
 *       400:
 *         description: Bad request. Missing or invalid parameters.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   description: Error message.
 *       404:
 *         description: Not found. The requested resource does not exist.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   description: Error message.
 *       500:
 *         description: Internal server error. Failed to delete the image.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   description: Error message.
 *                 error:
 *                   type: object
 *                   description: Details about the server error.
 */

const s3 = new S3({
  ...localStorageOptions(),
  accessKeyId: process.env.LIARA_ACCESS_KEY,
  secretAccessKey: process.env.LIARA_SECRET_KEY,
  endpoint: process.env.LIARA_ENDPOINT,
});

export async function DELETE(req: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    if (auth.role !== "Admin") {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }
    const body = await req.json();
    const { type, productId, imageKey, productImageType, key } = body as {
      type: string;
      productId?: number | string;
      imageKey?: string;
      productImageType?: string;
      key?: string;
    };

    // New: allow deleting arbitrary key for category banners
    if (type === "categoryBanner") {
      if (!key) {
        return NextResponse.json({ message: "key is required" }, { status: 400 });
      }
      try {
        const deleteParams = {
          Bucket: process.env.LIARA_BUCKET_NAME as string,
          Key: `categoryBanners/${key.replace(/^categoryBanners\//, "")}`,
        };
        const deleteResponse = await s3.deleteObject(deleteParams).promise();
        return NextResponse.json(
          { message: "Banner deleted successfully.", deletedKey: deleteParams.Key, deleteResponse },
          { status: 200 }
        );
      } catch (error) {
        return NextResponse.json({ message: "Failed to delete banner.", error }, { status: 500 });
      }
    }

    const parsedProductId = Number(productId);
    if (!type || !Number.isSafeInteger(parsedProductId) || parsedProductId < 1) {
      return NextResponse.json({ message: "Type and productId are required." }, { status: 400 });
    }

    // Fetch the product's slug and image fields from the database
    const product = await prisma.product.findUnique({
      where: { ProductId: parsedProductId },
      select: { Slug: true, img1: true, img2: true },
    });

    if (!product || !product.Slug) {
      return NextResponse.json(
        { message: "Product not found or slug is missing." },
        { status: 404 }
      );
    }

    const slug = product.Slug;

    if (type === "productImages") {
      const otherProducts = await prisma.product.findMany({
        where: { ProductId: { not: parsedProductId } },
        select: { Slug: true, img1: true, img2: true },
      });
      const referencedByOtherProducts = new Set(
        otherProducts
          .flatMap((otherProduct) => [otherProduct.img1, otherProduct.img2])
          .filter((storedPath): storedPath is string => Boolean(storedPath))
          .map(productImageStorageKey)
      );

      if (productImageType) {
        let imageToDelete: string | null = null;

        if (productImageType === "mini") {
          imageToDelete = product.img1;
        } else if (productImageType === "banner") {
          imageToDelete = product.img2;
        } else {
          return NextResponse.json(
            {
              message: "Invalid productImageType. Must be 'mini' or 'banner'.",
            },
            { status: 400 }
          );
        }

        if (!imageToDelete) {
          return NextResponse.json(
            { message: "No image found for the specified productImageType." },
            { status: 404 }
          );
        }

        const objectKey = productImageStorageKey(imageToDelete);
        if (referencedByOtherProducts.has(objectKey)) {
          return NextResponse.json(
            { message: "Image is still used by another product.", retainedKey: objectKey },
            { status: 409 }
          );
        }

        const deleteParams = { Bucket: process.env.LIARA_BUCKET_NAME as string, Key: objectKey };

        try {
          const deleteResponse = await s3.deleteObject(deleteParams).promise();

          return NextResponse.json(
            {
              message: "Image deleted successfully.",
              deletedKey: objectKey,
              deleteResponse,
            },
            { status: 200 }
          );
        } catch (error) {
          return NextResponse.json({ message: "Failed to delete image.", error }, { status: 500 });
        }
      } else {
        try {
          const prefixes = [productImageOwnerPrefix(parsedProductId)];
          const hasSameSlugProduct = otherProducts.some(
            (otherProduct) => otherProduct.Slug === slug
          );
          const legacySlug = sanitizeProductImageSlug(slug);
          if (!hasSameSlugProduct && legacySlug) {
            prefixes.push(`productImages/${legacySlug}/`);
            const legacyMediaSlug = sanitizeLegacyProductMediaSlug(slug);
            if (
              legacyMediaSlug &&
              legacyMediaSlug !== "_products" &&
              legacyMediaSlug !== legacySlug
            ) {
              prefixes.push(`productImages/${legacyMediaSlug}/`);
            }
          }

          const objectKeys = new Set<string>();
          for (const prefix of prefixes) {
            let continuationToken: string | undefined;
            do {
              const listResponse = await s3
                .listObjectsV2({
                  Bucket: process.env.LIARA_BUCKET_NAME as string,
                  Prefix: prefix,
                  ContinuationToken: continuationToken,
                })
                .promise();

              for (const object of listResponse.Contents ?? []) {
                if (object.Key && !referencedByOtherProducts.has(object.Key)) {
                  objectKeys.add(object.Key);
                }
              }
              continuationToken = listResponse.IsTruncated
                ? listResponse.NextContinuationToken
                : undefined;
            } while (continuationToken);
          }

          const keys = [...objectKeys];
          for (let offset = 0; offset < keys.length; offset += 1000) {
            await s3
              .deleteObjects({
                Bucket: process.env.LIARA_BUCKET_NAME as string,
                Delete: { Objects: keys.slice(offset, offset + 1000).map((Key) => ({ Key })) },
              })
              .promise();
          }

          return NextResponse.json(
            {
              message: "Product image objects deleted successfully.",
              deletedKeys: keys,
            },
            { status: 200 }
          );
        } catch (error) {
          return NextResponse.json(
            { message: "Failed to delete folder contents.", error },
            { status: 500 }
          );
        }
      }
    } else if (type === "overview-details-image") {
      if (!imageKey) {
        return NextResponse.json(
          { message: "imageKey is required for deleting a specific image." },
          { status: 400 }
        );
      }

      try {
        const deleteParams = {
          Bucket: process.env.LIARA_BUCKET_NAME as string,
          Key: imageKey,
        };

        const deleteResponse = await s3.deleteObject(deleteParams).promise();

        if (deleteResponse.DeleteMarker) {
          return NextResponse.json(
            { message: "Image deleted successfully.", deleteResponse },
            { status: 200 }
          );
        } else {
          return NextResponse.json(
            { message: "Image not deleted. Check the provided key." },
            { status: 404 }
          );
        }
      } catch (error) {
        return NextResponse.json({ message: "Failed to delete image.", error }, { status: 500 });
      }
    } else {
      return NextResponse.json({ message: "Invalid type provided." }, { status: 400 });
    }
  } catch (error) {
    return NextResponse.json({ message: "An unexpected error occurred.", error }, { status: 500 });
  }
}
