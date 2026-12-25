import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { prisma } from "@/lib/prisma"; // Adjust the path based on your project structure

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    if (auth.role?.toLowerCase() !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Parse the request body
    const body = await req.json();
    const { productId, qrCodeKey, qrCodeExpiryDays } = body;

    // Validate required fields
    if (!productId || !qrCodeKey || qrCodeExpiryDays === undefined) {
      return NextResponse.json(
        {
          error: "Missing required fields: productId, qrCodeKey, or qrCodeExpiryDays",
        },
        { status: 400 }
      );
    }

    // Update the product in the database
    const updatedProduct = await prisma.product.update({
      where: { ProductId: productId },
      data: {
        QrCode_Key: qrCodeKey,
        QrCode_expiryDays: qrCodeExpiryDays === null ? null : String(qrCodeExpiryDays),
      },
    });

    revalidateTag(TAGS.products, { expire: 0 });
    revalidateTag(TAGS.categories, { expire: 0 });
    revalidateTag(TAGS.sitemap, { expire: 0 });
    return NextResponse.json(
      {
        message: "QR Code details updated successfully",
        product: updatedProduct,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "An error occurred while updating QR Code details" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    if (auth.role?.toLowerCase() !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Parse the request body
    const body = await req.json();
    const { productId } = body;

    // Validate required field
    if (!productId) {
      return NextResponse.json({ error: "Missing required field: productId" }, { status: 400 });
    }

    // Update the product in the database by removing QR Code details
    const updatedProduct = await prisma.product.update({
      where: { ProductId: productId },
      data: {
        QrCode_Key: null,
        QrCode_expiryDays: null,
      },
    });

    revalidateTag(TAGS.products, { expire: 0 });
    revalidateTag(TAGS.categories, { expire: 0 });
    revalidateTag(TAGS.sitemap, { expire: 0 });
    return NextResponse.json(
      {
        message: "QR Code details removed successfully",
        product: updatedProduct,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: "An error occurred while removing QR Code details" },
      { status: 500 }
    );
  }
}
