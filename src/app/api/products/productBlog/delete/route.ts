// app/api/products/productBlog/delete/route.ts
import { S3 } from "aws-sdk";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { localStorageOptions } from "@/lib/s3/localStorageOptions";

const s3 = new S3({
  ...localStorageOptions(),
  accessKeyId: process.env.LIARA_ACCESS_KEY,
  secretAccessKey: process.env.LIARA_SECRET_KEY,
  endpoint: process.env.LIARA_ENDPOINT,
});

export async function DELETE(request: Request) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role?.toLowerCase() !== "admin") return errorResponse("Forbidden", 403);

  try {
    const { key } = await request.json();

    await s3
      .deleteObject({
        Bucket: process.env.LIARA_BUCKET_NAME!,
        Key: key,
      })
      .promise();

    revalidateTag(TAGS.products, "max");
    revalidateTag(TAGS.categories, "max");
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete error:", error);
    return NextResponse.json({ error: "Failed to delete image" }, { status: 500 });
  }
}
