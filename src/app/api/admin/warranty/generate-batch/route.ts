import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userOwnsWarrantyBranchCode } from "@/lib/warranty-branch-code";

/**
 * Generates multiple unique warranty codes in a batch
 */
export async function POST(request: Request) {
  try {
    // Auth check
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const userRole = auth.role;

    // Only admin or branch users can generate warranty codes
    if (userRole !== "Admin" && userRole !== "Branch") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { branchCode, yearMonth, count } = await request.json();

    if (
      !branchCode ||
      typeof branchCode !== "string" ||
      !yearMonth ||
      typeof yearMonth !== "string" ||
      !count
    ) {
      return NextResponse.json({ error: "کد شعبه، تاریخ و تعداد باید ارسال شود" }, { status: 400 });
    }

    if (
      userRole === "Branch" &&
      !(await userOwnsWarrantyBranchCode(Number(auth.userId), branchCode))
    ) {
      return NextResponse.json(
        { error: "You are not authorized to generate warranty codes for this branch" },
        { status: 403 }
      );
    }

    // Limit the maximum number of codes that can be generated at once
    const requestedCount = Math.min(count, 100);

    // Generate multiple unique warranty codes
    const warrantyCodes: string[] = [];
    const warrantyCodesSet = new Set<string>();

    // Get existing codes with this prefix for optimization
    const prefix = `${branchCode}-${yearMonth}`;
    const existingCodes = new Set<string>();
    const existingCodesResult = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT "warrantycode" FROM "info"."warranty"
      WHERE "warrantycode" LIKE ${prefix + "-%"}
    `;

    existingCodesResult.forEach((code) => {
      existingCodes.add(code.warrantycode as string);
    });

    // Generate codes
    for (let i = 0; i < requestedCount; i++) {
      let isUnique = false;
      let warrantyCode = "";
      let attempts = 0;
      const maxAttempts = 10;

      while (!isUnique && attempts < maxAttempts) {
        attempts++;
        // Generate random alphanumeric code
        const randomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
        warrantyCode = `${branchCode}-${yearMonth}-${randomCode}`;

        // Check if code is unique
        isUnique = !existingCodes.has(warrantyCode) && !warrantyCodesSet.has(warrantyCode);
      }

      // If we couldn't generate a unique code after max attempts, use timestamp + index as fallback
      if (!isUnique) {
        const timestamp = Date.now().toString(36).toUpperCase();
        warrantyCode = `${branchCode}-${yearMonth}-${timestamp}-${i}`;
      }

      warrantyCodes.push(warrantyCode);
      warrantyCodesSet.add(warrantyCode);
      existingCodes.add(warrantyCode);
    }

    return NextResponse.json({ warrantyCodes });
  } catch (error) {
    console.error("Error generating batch warranty codes:", error);
    return NextResponse.json({ error: "خطا در تولید کدهای گارانتی" }, { status: 500 });
  }
}
