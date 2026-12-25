import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

import { errorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { prisma } from "@/lib/prisma"; // Ensure your Prisma client is set up correctly

class InvalidSpecificationError extends Error {}

/**
 * @swagger
 * /api/specs/update:
 *   post:
 *     summary: Create, update, or delete product specifications.
 *     tags:
 *       - Product Specifications
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - productId
 *               - specs
 *             properties:
 *               productId:
 *                 type: integer
 *                 description: The ID of the product.
 *               specs:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     ProductSpecsId:
 *                       type: integer
 *                       description: ID of the specification (optional for new specs).
 *                     Name:
 *                       type: string
 *                       description: The internal name of the specification.
 *                     Title:
 *                       type: string
 *                       description: The display title of the specification.
 *                     Description:
 *                       type: string
 *                       description: Details about the specification.
 *                     Available:
 *                       type: boolean
 *                       description: Whether the specification is currently active.
 *     responses:
 *       200:
 *         description: Specifications updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Specifications updated successfully.
 *       400:
 *         description: Invalid input (e.g., missing productId or specs).
 *       500:
 *         description: Internal server error.
 */

export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role?.toLowerCase() !== "admin") return errorResponse("Forbidden", 403);
  try {
    const body = await request.json();
    const { productId, specs } = body;

    if (!productId) {
      return NextResponse.json({ message: "Product ID is required" }, { status: 400 });
    }
    if (!Number.isSafeInteger(productId) || productId < 1 || !Array.isArray(specs)) {
      return NextResponse.json({ message: "Invalid specifications" }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.productSpecs.updateMany({
        where: {
          ProductId: productId,
        },
        data: {
          Available: false,
        },
      });

      // Process each spec in the provided array
      for (const spec of specs) {
        if (
          !spec ||
          typeof spec !== "object" ||
          (spec.ProductSpecsId != null &&
            (!Number.isSafeInteger(spec.ProductSpecsId) || spec.ProductSpecsId < 0))
        ) {
          throw new InvalidSpecificationError();
        }
        if (spec.ProductSpecsId > 0) {
          // Update existing spec
          const updated = await tx.productSpecs.updateMany({
            where: {
              ProductSpecsId: spec.ProductSpecsId,
              ProductId: productId,
            },
            data: {
              Title: spec.Title,
              Description: spec.Description,
              Available: true,
              ModifyDate: new Date(),
            },
          });
          if (updated.count !== 1) throw new InvalidSpecificationError();
        } else {
          // Create new spec
          await tx.productSpecs.create({
            data: {
              ProductId: productId,
              Title: spec.Title,
              Description: spec.Description,
              Available: true,
              Name: "", // This field is required but not used in your app's UI
            },
          });
        }
      }
    });

    revalidateTag(TAGS.productSpecs, "max");
    return NextResponse.json({ message: "Specs updated successfully" });
  } catch (error) {
    if (error instanceof InvalidSpecificationError) {
      return NextResponse.json({ message: "Invalid specification for product" }, { status: 400 });
    }
    console.error("Error updating product specs:", error);
    return NextResponse.json({ message: "Error updating product specs" }, { status: 500 });
  }
}
