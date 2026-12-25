import { NextResponse } from "next/server";

import { errorResponse, notFoundResponse, serverErrorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  assignWarehouseProductSchema,
  validateBody,
  validateParams,
  warehouseIdParamSchema,
} from "@/lib/validation";

export async function GET(request: Request, props: { params: Promise<{ warehouseId: string }> }) {
  const [params, auth] = await Promise.all([props.params, requireAuth()]);
  if (auth instanceof NextResponse) return auth;
  if (auth.role?.toLowerCase() !== "admin") return errorResponse("Forbidden", 403);
  try {
    const paramValidation = validateParams(params, warehouseIdParamSchema);
    if ("error" in paramValidation) return paramValidation.error;
    const warehouseId = paramValidation.data.warehouseId;

    const products = await prisma.warehouseproduct.findMany({
      where: {
        warehouseid: warehouseId,
      },
      include: {
        Product: {
          include: {
            ProductGrade: true,
          },
        },
        ProductGrade: true,
      },
      orderBy: {
        Product: {
          Type: "asc",
        },
      },
    });

    const formattedProducts = products.map((product) => ({
      warehouseproductid: product.warehouseproductid, // Include the unique identifier
      ProductId: product.ProductId,
      Type: product.Product.Type,
      Name: product.Product.Name,
      quantity: product.quantity || 0,
      ProductGradeId: product.ProductGradeId,
      ProductGrade: product.ProductGrade,
      availableGrades: product.Product.ProductGrade,
    }));

    return NextResponse.json(formattedProducts);
  } catch (error) {
    console.error("Error fetching warehouse products:", error);
    return serverErrorResponse("خطا در دریافت محصولات انبار");
  }
}

export async function POST(request: Request, props: { params: Promise<{ warehouseId: string }> }) {
  const [params, auth] = await Promise.all([props.params, requireAuth()]);
  if (auth instanceof NextResponse) return auth;
  if (auth.role?.toLowerCase() !== "admin") return errorResponse("Forbidden", 403);
  try {
    const paramValidation = validateParams(params, warehouseIdParamSchema);
    if ("error" in paramValidation) return paramValidation.error;
    const warehouseId = paramValidation.data.warehouseId;

    const bodyValidation = await validateBody(request, assignWarehouseProductSchema);
    if ("error" in bodyValidation) return bodyValidation.error;

    const { productId, quantity, ProductGradeId } = bodyValidation.data;
    const gradeId = ProductGradeId ?? null;

    const result = await prisma.$transaction(async (tx) => {
      // Serialize assignments for this warehouse before checking for the product/grade row.
      const warehouses = await tx.$queryRaw<{ warehouseid: number }[]>`
        SELECT "warehouseid"
        FROM "support"."warehouse"
        WHERE "warehouseid" = ${warehouseId}
        FOR UPDATE
      `;
      if (warehouses.length === 0) return { kind: "missing-warehouse" as const };

      if (gradeId !== null) {
        const gradeResult = await tx.$queryRaw<Record<string, unknown>[]>`
          SELECT * FROM "support"."ProductGrade"
          WHERE "ProductGradeId" = ${gradeId}
          AND "ProductId" = ${productId}
        `;
        if (gradeResult.length === 0) return { kind: "invalid-grade" as const };
      }

      const productResult = await tx.$queryRaw<Record<string, unknown>[]>`
        SELECT * FROM "support"."Product" WHERE "ProductId" = ${productId}
      `;
      if (productResult.length === 0) return { kind: "missing-product" as const };

      const existing = await tx.$queryRaw<Record<string, unknown>[]>`
        SELECT * FROM "support"."warehouseproduct"
        WHERE "warehouseid" = ${warehouseId}
        AND "ProductId" = ${productId}
        AND "ProductGradeId" IS NOT DISTINCT FROM ${gradeId}::int
      `;

      if (existing.length > 0) {
        const updated = await tx.$queryRaw<Record<string, unknown>[]>`
          UPDATE "support"."warehouseproduct"
          SET "quantity" = COALESCE("quantity", 0) + ${quantity}
          WHERE "warehouseid" = ${warehouseId}
          AND "ProductId" = ${productId}
          AND "ProductGradeId" IS NOT DISTINCT FROM ${gradeId}::int
          RETURNING *
        `;
        return { kind: "saved" as const, status: 200, warehouseProduct: updated[0] };
      }

      const inserted = await tx.$queryRaw<Record<string, unknown>[]>`
        INSERT INTO "support"."warehouseproduct" ("warehouseid", "ProductId", "quantity", "ProductGradeId")
        VALUES (
          ${warehouseId},
          ${productId},
          ${quantity},
          ${gradeId}::int
        )
        RETURNING *
      `;
      return { kind: "saved" as const, status: 201, warehouseProduct: inserted[0] };
    });

    if (result.kind === "missing-warehouse") return notFoundResponse("انبار یافت نشد");
    if (result.kind === "missing-product") return notFoundResponse("محصول یافت نشد");
    if (result.kind === "invalid-grade") return errorResponse("گرید محصول معتبر نیست", 400);
    return NextResponse.json(result.warehouseProduct, { status: result.status });
  } catch (error) {
    console.error("Error adding product to warehouse:", error);
    return serverErrorResponse("خطا در افزودن محصول به انبار");
  }
}
