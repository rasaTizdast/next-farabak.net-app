import { NextResponse } from "next/server";

import { errorResponse, notFoundResponse, serverErrorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { canAccessBranch } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import {
  assignBranchProductSchema,
  branchIdParamSchema,
  validateBody,
  validateParams,
} from "@/lib/validation";

/**
 * @swagger
 * /api/admin/branches/{branchId}/products:
 *   get:
 *     summary: Get all products for a specific branch
 *     parameters:
 *       - name: branchId
 *         in: path
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID of the branch
 *     responses:
 *       200:
 *         description: List of products for the branch
 *       404:
 *         description: Branch not found
 *       500:
 *         description: Server error
 */
export async function GET(request: Request, props: { params: Promise<{ branchId: string }> }) {
  const [params, auth] = await Promise.all([props.params, requireAuth()]);
  if (auth instanceof NextResponse) return auth;
  const paramValidation = validateParams(params, branchIdParamSchema);
  if ("error" in paramValidation) return paramValidation.error;
  try {
    const branchId = paramValidation.data.branchId;
    if (!(await canAccessBranch(auth, branchId))) return errorResponse("Forbidden", 403);

    // Check if branch exists
    const branchResult = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM "support"."branch"
      WHERE "branchid" = ${branchId}
    `;

    const branch = branchResult[0];

    if (!branch) {
      return notFoundResponse("شعبه یافت نشد");
    }

    // Get all branch products with product details without pagination
    const branchProducts = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT 
        bp."branchproductid",
        bp."branchid",
        bp."ProductId",
        bp."quantity",
        p."Type",
        p."img1" as "Image",
        p."Price",
        p."Discount"
      FROM "support"."branchproduct" bp
      JOIN "support"."Product" p ON bp."ProductId" = p."ProductId"
      WHERE bp."branchid" = ${branchId}
      ORDER BY p."Type"
    `;

    return NextResponse.json(branchProducts);
  } catch (error) {
    console.error("Error fetching branch products:", error);
    return serverErrorResponse("خطا در بارگذاری محصولات شعبه");
  }
}

/**
 * @swagger
 * /api/admin/branches/{branchId}/products:
 *   post:
 *     summary: Add a product to a branch
 *     parameters:
 *       - name: branchId
 *         in: path
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID of the branch
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               productId:
 *                 type: integer
 *               quantity:
 *                 type: integer
 *     responses:
 *       201:
 *         description: Product added to branch
 *       400:
 *         description: Bad request - missing fields or product already exists
 *       404:
 *         description: Branch or product not found
 *       500:
 *         description: Server error
 */
export async function POST(request: Request, props: { params: Promise<{ branchId: string }> }) {
  const [params, auth] = await Promise.all([props.params, requireAuth()]);
  if (auth instanceof NextResponse) return auth;
  const paramValidation = validateParams(params, branchIdParamSchema);
  if ("error" in paramValidation) return paramValidation.error;
  const bodyValidation = await validateBody(request, assignBranchProductSchema);
  if ("error" in bodyValidation) return bodyValidation.error;
  try {
    const branchId = paramValidation.data.branchId;
    if (!(await canAccessBranch(auth, branchId))) return errorResponse("Forbidden", 403);
    const { productId, quantity } = bodyValidation.data;

    // Check if branch exists
    const branchResult = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM "support"."branch"
      WHERE "branchid" = ${branchId}
    `;

    if (branchResult.length === 0) {
      return notFoundResponse("شعبه یافت نشد");
    }

    // Check if product exists
    const productResult = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM "support"."Product"
      WHERE "ProductId" = ${productId}
    `;

    if (productResult.length === 0) {
      return notFoundResponse("محصول یافت نشد");
    }

    // Check if product already exists in branch
    const existingProduct = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM "support"."branchproduct"
      WHERE "branchid" = ${branchId} AND "ProductId" = ${productId}
    `;

    if (existingProduct.length > 0) {
      // If product exists, update quantity
      const updatedProduct = await prisma.$queryRaw<Record<string, unknown>[]>`
        UPDATE "support"."branchproduct"
        SET "quantity" = "quantity" + ${quantity}
        WHERE "branchid" = ${branchId} AND "ProductId" = ${productId}
        RETURNING *
      `;

      return NextResponse.json(updatedProduct[0], { status: 200 });
    }

    // Add product to branch
    const newBranchProduct = await prisma.$queryRaw<Record<string, unknown>[]>`
      INSERT INTO "support"."branchproduct" ("branchid", "ProductId", "quantity")
      VALUES (${branchId}, ${productId}, ${quantity})
      RETURNING *
    `;

    return NextResponse.json(newBranchProduct[0], { status: 201 });
  } catch (error) {
    console.error("Error adding product to branch:", error);
    return serverErrorResponse("خطا در افزودن محصول به شعبه");
  }
}
