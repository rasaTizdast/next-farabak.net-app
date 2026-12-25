import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { prisma } from "@/lib/prisma"; // Adjust path to your Prisma instance

/**
 * @swagger
 * /api/productOverviewDetails/update:
 *   put:
 *     summary: Update product overview details.
 *     description: Updates the product overview details by adding or removing associations with the provided details.
 *     tags:
 *       - productOverviewDetails
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               productId:
 *                 type: integer
 *                 description: ID of the product to update.
 *                 example: 101
 *               selectedDetails:
 *                 type: array
 *                 description: Array of details to associate with the product.
 *                 items:
 *                   type: object
 *                   properties:
 *                     ProductOverviewDetailsId:
 *                       type: integer
 *                       description: ID of the product overview detail.
 *                       example: 201
 *               ProductName:
 *                 type: string
 *                 description: Name of the product.
 *                 example: "Sample Product"
 *     responses:
 *       200:
 *         description: Product overview details updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: "Product overview details updated successfully"
 *       400:
 *         description: Invalid input data.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *                   example: "Invalid input. 'productId' and 'selectedDetails' are required."
 *       500:
 *         description: Internal server error.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *                   example: "Internal server error. Please try again later."
 */

export async function PUT(req: Request) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role?.toLowerCase() !== "admin") return errorResponse("Forbidden", 403);
  try {
    const body = await req.json();
    const { productId, selectedDetails, ProductName } = body;

    // Validate input
    if (!productId || !Array.isArray(selectedDetails) || !ProductName) {
      return NextResponse.json(
        {
          error: "Invalid input. 'productId' and 'selectedDetails' are required.",
        },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      const currentDetails = await tx.details_ProductOverviewDetails.findMany({
        where: { productid: productId },
        select: { ProductOverviewDetailsId: true },
      });
      const currentIds = new Set(
        currentDetails
          .map((detail) => detail.ProductOverviewDetailsId)
          .filter((id): id is number => id !== null)
      );
      const selectedIds = new Set<number>(
        selectedDetails
          .map(
            (detail: { ProductOverviewDetailsId: number | null }) => detail.ProductOverviewDetailsId
          )
          .filter((id: number | null): id is number => id !== null)
      );

      for (const id of selectedIds) {
        if (!currentIds.has(id)) {
          await tx.details_ProductOverviewDetails.create({
            data: { ProductName, ProductOverviewDetailsId: id, productid: productId },
          });
        }
      }
      for (const id of currentIds) {
        if (!selectedIds.has(id)) {
          await tx.details_ProductOverviewDetails.deleteMany({
            where: { ProductOverviewDetailsId: id, productid: productId },
          });
        }
      }
    });

    revalidateTag(TAGS.productOverview, "max");
    return NextResponse.json({
      message: "Product overview details updated successfully",
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "Internal server error. Please try again later." },
      { status: 500 }
    );
  }
}
