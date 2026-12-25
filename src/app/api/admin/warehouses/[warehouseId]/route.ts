import { NextResponse } from "next/server";

import { errorResponse, notFoundResponse, serverErrorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  updateWarehouseSchema,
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
    const id = paramValidation.data.warehouseId;

    const result = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT w."warehouseid", w."name", w."location", w."createdat",
             COALESCE(COUNT(DISTINCT wp."ProductId"), 0)::integer as "productCount",
             COALESCE(SUM(wp."quantity"), 0)::integer as "totalQuantity"
      FROM "support"."warehouse" w
      LEFT JOIN "support"."warehouseproduct" wp ON w."warehouseid" = wp."warehouseid"
      WHERE w."warehouseid" = ${id}
      GROUP BY w."warehouseid", w."name", w."location", w."createdat"
    `;

    if (result.length === 0) {
      return notFoundResponse("انبار یافت نشد");
    }
    return NextResponse.json(result[0]);
  } catch (error) {
    console.error("Error fetching warehouse:", error);
    return serverErrorResponse("خطا در دریافت انبار");
  }
}

export async function PUT(request: Request, props: { params: Promise<{ warehouseId: string }> }) {
  const [params, auth] = await Promise.all([props.params, requireAuth()]);
  if (auth instanceof NextResponse) return auth;
  if (auth.role?.toLowerCase() !== "admin") return errorResponse("Forbidden", 403);
  try {
    const paramValidation = validateParams(params, warehouseIdParamSchema);
    if ("error" in paramValidation) return paramValidation.error;
    const id = paramValidation.data.warehouseId;

    const bodyValidation = await validateBody(request, updateWarehouseSchema);
    if ("error" in bodyValidation) return bodyValidation.error;

    const { name, location } = bodyValidation.data;

    // If name is being updated, check for duplicates
    if (name) {
      const existingWarehouse = await prisma.$queryRaw<Record<string, unknown>[]>`
        SELECT "warehouseid" FROM "support"."warehouse" 
        WHERE LOWER("name") = LOWER(${name}) AND "warehouseid" != ${id}
      `;

      if (existingWarehouse.length > 0) {
        return errorResponse("نام انبار تکراری است. لطفاً نام دیگری انتخاب کنید.", 409);
      }
    }

    const updated = await prisma.$queryRaw<Record<string, unknown>[]>`
      UPDATE "support"."warehouse"
      SET "name" = COALESCE(${name}, "name"),
          "location" = COALESCE(${location}, "location")
      WHERE "warehouseid" = ${id}
      RETURNING *
    `;

    if (updated.length === 0) {
      return notFoundResponse("انبار یافت نشد");
    }
    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error("Error updating warehouse:", error);

    // Handle unique constraint violation at database level as fallback
    if (error instanceof Error && error.message.includes("unique")) {
      return errorResponse("نام انبار تکراری است. لطفاً نام دیگری انتخاب کنید.", 409);
    }

    return serverErrorResponse("خطا در بروزرسانی انبار");
  }
}

export async function DELETE(
  request: Request,
  props: { params: Promise<{ warehouseId: string }> }
) {
  const [params, auth] = await Promise.all([props.params, requireAuth()]);
  if (auth instanceof NextResponse) return auth;
  if (auth.role?.toLowerCase() !== "admin") return errorResponse("Forbidden", 403);
  try {
    const paramValidation = validateParams(params, warehouseIdParamSchema);
    if ("error" in paramValidation) return paramValidation.error;
    const id = paramValidation.data.warehouseId;

    const result = await prisma.$transaction(async (tx) => {
      // The row lock coordinates with inventory inserts that check the warehouse foreign key.
      const warehouses = await tx.$queryRaw<{ warehouseid: number }[]>`
        SELECT "warehouseid"
        FROM "support"."warehouse"
        WHERE "warehouseid" = ${id}
        FOR UPDATE
      `;

      if (warehouses.length === 0) return { kind: "missing" as const };

      const [inventory] = await tx.$queryRaw<
        { rowCount: number; productCount: number; totalQuantity: number }[]
      >`
        SELECT COUNT(*)::integer AS "rowCount",
               COUNT(DISTINCT "ProductId")::integer AS "productCount",
               COALESCE(SUM("quantity"), 0)::integer AS "totalQuantity"
        FROM "support"."warehouseproduct"
        WHERE "warehouseid" = ${id}
      `;

      if ((inventory?.rowCount ?? 0) > 0) {
        return {
          kind: "has-stock" as const,
          productCount: inventory.productCount,
          totalQuantity: inventory.totalQuantity,
        };
      }

      const deleted = await tx.$queryRaw<Record<string, unknown>[]>`
        DELETE FROM "support"."warehouse"
        WHERE "warehouseid" = ${id}
        RETURNING *
      `;

      return deleted.length > 0
        ? { kind: "deleted" as const, warehouse: deleted[0] }
        : { kind: "missing" as const };
    });

    if (result.kind === "missing") {
      return notFoundResponse("انبار یافت نشد");
    }

    if (result.kind === "has-stock") {
      return NextResponse.json(
        {
          success: false,
          code: "WAREHOUSE_HAS_STOCK",
          error:
            "این انبار تا زمانی که موجودی دارد قابل حذف نیست. ابتدا موجودی محصولات را به انبار دیگری منتقل کنید یا آن را از سیستم موجودی خارج کنید.",
          productCount: result.productCount,
          totalQuantity: result.totalQuantity,
        },
        { status: 409 }
      );
    }

    return NextResponse.json(result.warehouse);
  } catch (error) {
    console.error("Error deleting warehouse:", error);
    return serverErrorResponse("خطا در حذف انبار");
  }
}
