import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

type warranty = {
  expirydate: Date;
  startdate: Date;
  status: string;
  warrantyid: number;
};

/**
 * Public endpoint for checking warranty status and updating it to "Requested"
 * Supports two modes:
 * 1. checkOnly - Just retrieve warranty info without changing status
 * 2. confirm - Confirm the warranty request and update the status
 */
export async function POST(request: Request) {
  try {
    const { warrantycode, checkOnly = false } = await request.json();

    if (!warrantycode) {
      return NextResponse.json({ error: "کد گارانتی نمی‌تواند خالی باشد" }, { status: 400 });
    }

    // Check if warranty exists and get its details
    const warranty = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT w."expirydate", w."startdate", w."status", w."warrantyid"
      FROM "info"."warranty" w
      WHERE w."warrantycode" = ${warrantycode}
      LIMIT 1
    `;

    if ((warranty as warranty[]).length === 0) {
      return NextResponse.json({ error: "کد گارانتی وارد شده معتبر نیست" }, { status: 404 });
    }

    const warrantyData = (warranty as warranty[])[0];

    // Check if warranty is expired
    const today = new Date();
    const expiryDate = new Date(warrantyData.expirydate);
    const isExpired = expiryDate < today;

    // If checkOnly flag is true, just return the warranty data without changing status
    if (checkOnly) {
      if (isExpired) {
        return NextResponse.json({
          status: "expired",
          message: "مدت زمان گارانتی به پایان رسیده است",
          data: {
            isValid: false,
            expiryDate: warrantyData.expirydate,
            startDate: warrantyData.startdate,
            status: warrantyData.status,
          },
        });
      } else if (warrantyData.status === "Requested") {
        return NextResponse.json({
          status: "already_requested",
          message: "این گارانتی قبلاً درخواست بررسی شده است",
          data: {
            isValid: true,
            expiryDate: warrantyData.expirydate,
            startDate: warrantyData.startdate,
            status: warrantyData.status,
          },
        });
      } else {
        return NextResponse.json({
          status: "active",
          message: "گارانتی فعال است",
          data: {
            isValid: true,
            expiryDate: warrantyData.expirydate,
            startDate: warrantyData.startdate,
            status: warrantyData.status,
          },
        });
      }
    }

    // Both the explicit confirmation and the legacy path claim the active row atomically.
    if (warrantyData.status === "Active" && !isExpired) {
      const updated = await prisma.$queryRaw<{ warrantyid: number }[]>`
        UPDATE "info"."warranty"
        SET "status" = 'Requested'
        WHERE "warrantyid" = ${warrantyData.warrantyid}
          AND "status" = 'Active'
        RETURNING "warrantyid"
      `;

      if (updated.length > 0) {
        return NextResponse.json({
          status: "success",
          message: "درخواست بررسی گارانتی با موفقیت ثبت شد",
          data: {
            isValid: true,
            expiryDate: warrantyData.expirydate,
            startDate: warrantyData.startdate,
            status: "Requested",
          },
        });
      }

      // Another request changed the row after our initial read; use its current state.
      const currentRows = await prisma.$queryRaw<warranty[]>`
        SELECT w."expirydate", w."startdate", w."status", w."warrantyid"
        FROM "info"."warranty" w
        WHERE w."warrantyid" = ${warrantyData.warrantyid}
        LIMIT 1
      `;
      if (currentRows.length === 0) {
        return NextResponse.json({ error: "کد گارانتی وارد شده معتبر نیست" }, { status: 404 });
      }

      const currentWarranty = currentRows[0];
      const currentExpired = new Date(currentWarranty.expirydate) < new Date();
      if (currentExpired) {
        return NextResponse.json({
          status: "expired",
          message: "مدت زمان گارانتی به پایان رسیده است",
          data: {
            isValid: false,
            expiryDate: currentWarranty.expirydate,
            startDate: currentWarranty.startdate,
            status: currentWarranty.status,
          },
        });
      }

      return NextResponse.json({
        status: "already_requested",
        message: "این گارانتی قبلاً درخواست بررسی شده است",
        data: {
          isValid: true,
          expiryDate: currentWarranty.expirydate,
          startDate: currentWarranty.startdate,
          status: currentWarranty.status,
        },
      });
    } else if (isExpired) {
      return NextResponse.json({
        status: "expired",
        message: "مدت زمان گارانتی به پایان رسیده است",
        data: {
          isValid: false,
          expiryDate: warrantyData.expirydate,
          startDate: warrantyData.startdate,
          status: warrantyData.status,
        },
      });
    } else {
      return NextResponse.json({
        status: "already_requested",
        message: "این گارانتی قبلاً درخواست بررسی شده است",
        data: {
          isValid: true,
          expiryDate: warrantyData.expirydate,
          startDate: warrantyData.startdate,
          status: warrantyData.status,
        },
      });
    }
  } catch (error) {
    console.error("Error checking warranty status:", error);
    return NextResponse.json({ error: "خطا در بررسی وضعیت گارانتی" }, { status: 500 });
  }
}
