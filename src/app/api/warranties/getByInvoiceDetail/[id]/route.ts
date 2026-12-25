import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Fetches warranty information for a specific invoice detail ID
 */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const invoiceDetailId = parseInt(params.id);

    if (isNaN(invoiceDetailId)) {
      return NextResponse.json({ error: "شناسه جزئیات فاکتور نامعتبر است" }, { status: 400 });
    }

    if (auth.role !== "Admin") {
      const userId = Number(auth.userId);
      if (!Number.isSafeInteger(userId) || userId < 1) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const invoiceDetail = await prisma.invoice_Details.findFirst({
        where: { Invoice_Details: invoiceDetailId },
        select: { Invoice: { select: { UserId: true } } },
      });

      if (invoiceDetail && Number(invoiceDetail.Invoice?.UserId) !== userId) {
        return NextResponse.json({ error: "Warranty not found" }, { status: 404 });
      }
    }

    // Get warranty information for this invoice detail
    const warranty = await prisma.warranty.findFirst({
      where: {
        invoicedetailid: invoiceDetailId,
      },
    });

    return NextResponse.json({ warranty });
  } catch (error) {
    console.error("Error fetching warranty:", error);
    return NextResponse.json(
      { error: "خطایی هنگام دریافت اطلاعات گارانتی رخ داده است" },
      { status: 500 }
    );
  }
}
