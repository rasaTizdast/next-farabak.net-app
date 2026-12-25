import { S3 } from "aws-sdk";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { errorResponse } from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma"; // Adjust the import based on your Prisma setup
import { localStorageOptions } from "@/lib/s3/localStorageOptions";

const s3 = new S3({
  ...localStorageOptions(),
  accessKeyId: process.env.LIARA_ACCESS_KEY,
  secretAccessKey: process.env.LIARA_SECRET_KEY,
  endpoint: process.env.LIARA_ENDPOINT,
});

function parseCanonicalId(value: string) {
  if (!/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export async function DELETE(request: Request, props: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role?.toLowerCase() !== "admin") return errorResponse("Forbidden", 403);

  const params = await props.params;
  const id = parseCanonicalId(params.id);
  if (id === null) return errorResponse("Invalid ID", 400);

  try {
    const showcase = await prisma.showcase_products.findUnique({
      where: { id },
    });

    if (showcase?.image) {
      await s3
        .deleteObject({
          Bucket: process.env.LIARA_BUCKET_NAME!,
          Key: showcase.image,
        })
        .promise();
    }

    await prisma.showcase_products.delete({
      where: { id },
    });

    revalidateTag("showcase-products", "max");
    revalidatePath("/");

    return NextResponse.json({ message: "محصول نمایشی با موفقیت حذف شد." });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "خطا در حذف محصول نمایشی." }, { status: 500 });
  }
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role?.toLowerCase() !== "admin") return errorResponse("Forbidden", 403);

  const params = await props.params;
  try {
    const { id } = params;
    const data = await request.json();

    // Update the showcase product in the database
    const updatedProduct = await prisma.showcase_products.update({
      where: { id: parseInt(id) },
      data: {
        order: data.order,
        // Can add other updatable fields here if needed
      },
    });

    revalidateTag("showcase-products", "max");
    revalidatePath("/");

    return NextResponse.json(updatedProduct);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "خطا در بروزرسانی محصول نمایشی." }, { status: 500 });
  }
}
