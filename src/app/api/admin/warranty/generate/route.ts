import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userOwnsWarrantyBranchCode } from "@/lib/warranty-branch-code";

/**
 * Generates a unique warranty code based on branch code and year/month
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

    const { branchCode, yearMonth } = await request.json();

    if (
      !branchCode ||
      typeof branchCode !== "string" ||
      !yearMonth ||
      typeof yearMonth !== "string"
    ) {
      return NextResponse.json({ error: "کد شعبه و تاریخ باید ارسال شود" }, { status: 400 });
    }

    if (
      userRole === "Branch" &&
      !(await userOwnsWarrantyBranchCode(Number(auth.userId), branchCode))
    ) {
      return NextResponse.json(
        { error: "You are not authorized to generate a warranty code for this branch" },
        { status: 403 }
      );
    }

    // Generate unique warranty code
    let isUnique = false;
    let warrantyCode = "";
    let attempts = 0;
    const maxAttempts = 10;

    while (!isUnique && attempts < maxAttempts) {
      attempts++;
      // Generate random alphanumeric code
      const randomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
      warrantyCode = `${branchCode}-${yearMonth}-${randomCode}`;

      // Check if code exists in database
      const existingCode = await prisma.$queryRaw<Record<string, unknown>[]>`
        SELECT "warrantycode" FROM "info"."warranty"
        WHERE "warrantycode" = ${warrantyCode}
        LIMIT 1
      `;

      isUnique = existingCode.length === 0;
    }

    // If we couldn't generate a unique code after max attempts, use timestamp as fallback
    if (!isUnique) {
      const timestamp = Date.now().toString(36).toUpperCase();
      warrantyCode = `${branchCode}-${yearMonth}-${timestamp}`;
    }

    return NextResponse.json({ warrantyCode });
  } catch (error) {
    console.error("Error generating warranty code:", error);
    return NextResponse.json({ error: "خطا در تولید کد گارانتی" }, { status: 500 });
  }
}
