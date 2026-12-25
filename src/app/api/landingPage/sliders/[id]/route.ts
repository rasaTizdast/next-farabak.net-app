import { S3 } from "aws-sdk";
import { revalidatePath } from "next/cache";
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
    const slider = await prisma.sliders.findFirst({
      where: { id },
    });

    // Delete image from S3 if exists
    if (slider?.image_URL) {
      const imageKey = slider.image_URL.startsWith("slider-imgs/")
        ? slider.image_URL
        : `slider-imgs/${slider.image_URL}`;
      await s3
        .deleteObject({
          Bucket: process.env.LIARA_BUCKET_NAME!,
          Key: imageKey,
        })
        .promise();
    }

    // Delete the slider from the database
    await prisma.sliders.delete({
      where: { id },
    });

    revalidatePath("/");

    return NextResponse.json({ message: "اسلایدر با موفقیت حذف شد." });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "خطا در حذف اسلایدر." }, { status: 500 });
  }
}
