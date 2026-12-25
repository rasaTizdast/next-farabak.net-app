import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function parseId(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    if (auth.role !== "Admin" && auth.role !== "Branch") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let branchId: number | null = null;
    if (auth.role === "Branch") {
      const branch = await prisma.branch.findFirst({
        where: { UserID: Number(auth.userId) },
        select: { branchid: true },
      });
      if (!branch) {
        return NextResponse.json({ error: "No branch found for this user" }, { status: 403 });
      }
      branchId = branch.branchid;
    }

    const body = await request.json();
    const invoiceId = parseId(body.invoiceId);
    const invoiceDetailId = parseId(body.invoiceDetailId);
    const productId = parseId(body.productId);
    const { warrantyData } = body;

    if (!invoiceId || !invoiceDetailId || !productId || !warrantyData) {
      return NextResponse.json({ error: "Missing or invalid required fields" }, { status: 400 });
    }

    if (!warrantyData.warrantycode || !warrantyData.startdate || !warrantyData.expirydate) {
      return NextResponse.json({ error: "Missing warranty details" }, { status: 400 });
    }

    const requestedBranchId =
      warrantyData.branchId === undefined ||
      warrantyData.branchId === null ||
      warrantyData.branchId === ""
        ? null
        : Number(warrantyData.branchId);
    if (requestedBranchId !== null && !Number.isSafeInteger(requestedBranchId)) {
      return NextResponse.json({ error: "Invalid branch ID" }, { status: 400 });
    }

    if (branchId !== null && requestedBranchId !== null && requestedBranchId !== branchId) {
      return NextResponse.json(
        { error: "You are not authorized to create a warranty for this branch" },
        { status: 403 }
      );
    }

    const selectedBranchId = requestedBranchId ?? branchId;
    if (!selectedBranchId) {
      return NextResponse.json({ error: "Branch ID is required" }, { status: 400 });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { Invoiceid: invoiceId },
      select: { UserId: true },
    });
    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    if (branchId !== null && invoice.UserId !== Number(auth.userId)) {
      const existingWarranty = await prisma.warranty.findFirst({
        where: { branchid: branchId, Invoice_Details: { Invoiceid: invoiceId } },
        select: { warrantyid: true },
      });
      if (!existingWarranty) {
        return NextResponse.json(
          { error: "You are not authorized to create a warranty for this invoice" },
          { status: 403 }
        );
      }
    }

    const detail = await prisma.invoice_Details.findUnique({
      where: { Invoice_Details: invoiceDetailId },
      select: { Invoiceid: true, ProductId: true },
    });
    if (!detail || detail.Invoiceid !== invoiceId || detail.ProductId !== productId) {
      return NextResponse.json(
        { error: "The invoice detail does not match the invoice and product" },
        { status: 400 }
      );
    }

    const data = {
      userid: invoice.UserId || 0,
      invoicedetailid: invoiceDetailId,
      branchid: selectedBranchId,
      warrantycode: warrantyData.warrantycode,
      ProductId: detail.ProductId,
      startdate: warrantyData.startdate,
      expirydate: warrantyData.expirydate,
      status: determineWarrantyStatus(warrantyData.expirydate),
    };

    let newWarranty;
    if (warrantyData.dontReduceStock) {
      newWarranty = await prisma.warranty.create({ data });
    } else {
      const branchProduct = await prisma.branchproduct.findFirst({
        where: { branchid: selectedBranchId, ProductId: detail.ProductId },
      });
      if (!branchProduct || branchProduct.quantity === null || branchProduct.quantity <= 0) {
        return NextResponse.json(
          { error: "The selected branch does not have this product in stock" },
          { status: 400 }
        );
      }

      [newWarranty] = await prisma.$transaction([
        prisma.warranty.create({ data }),
        prisma.branchproduct.update({
          where: { branchproductid: branchProduct.branchproductid },
          data: { quantity: { decrement: 1 } },
        }),
      ]);
    }

    return NextResponse.json(
      { message: "Warranty created successfully", warranty: newWarranty },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating warranty:", error);
    return NextResponse.json({ error: "Failed to create warranty" }, { status: 500 });
  }
}

// Helper function to determine warranty status based on expiry date
function determineWarrantyStatus(expiryDate: string): string {
  // Compare expiry date with current date
  const currentDate = new Date();
  const expiry = new Date(expiryDate);

  if (expiry < currentDate) {
    return "Expired";
  } else {
    return "Active";
  }
}
