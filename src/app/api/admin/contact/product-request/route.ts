import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";

const unavailableResponse = {
  code: "PRODUCT_REQUEST_UNAVAILABLE",
  error: "ثبت درخواست محصول در سامانه فعال نیست. لطفاً با مدیر سیستم تماس بگیرید.",
};

export async function POST(_request: Request) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    if (auth.role !== "Branch") {
      return NextResponse.json({ error: "دسترسی غیرمجاز" }, { status: 403 });
    }

    // The product-request feature has no durable receiver or delivery integration yet.
    return NextResponse.json(unavailableResponse, { status: 501 });
  } catch (error) {
    console.error("Error checking product request availability:", error);
    return NextResponse.json({ error: "خطا در ثبت درخواست" }, { status: 500 });
  }
}
