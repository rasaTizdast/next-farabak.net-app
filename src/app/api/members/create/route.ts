import { S3 } from "aws-sdk";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { validateMemberForm } from "@/lib/members/validation";
import { prisma } from "@/lib/prisma";
import { localStorageOptions } from "@/lib/s3/localStorageOptions";

const s3 = new S3({
  ...localStorageOptions(),
  accessKeyId: process.env.LIARA_ACCESS_KEY,
  secretAccessKey: process.env.LIARA_SECRET_KEY,
  endpoint: process.env.LIARA_ENDPOINT,
});

export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== "Admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const formData = await request.formData();
    const { data, errors } = validateMemberForm(formData);
    if (!data) {
      return NextResponse.json(
        { error: "اطلاعات عضو نامعتبر است.", fields: errors },
        { status: 400 }
      );
    }
    const { file, name, role, desc, phone, slug } = data;

    let imageUrl = "";

    if (file) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const key = `member-images/${file.name}`;

      await s3
        .putObject({
          Bucket: process.env.LIARA_BUCKET_NAME!,
          Key: key,
          Body: buffer,
          ContentType: file.type,
        })
        .promise();

      imageUrl = file.name;
    }

    const newMember = await prisma.members.create({
      data: {
        main_pic: imageUrl,
        Name: name,
        Role: role,
        main_description: desc,
        phonenumber: phone,
        Slug: slug,
      },
    });

    revalidateTag(TAGS.members, "max");
    return NextResponse.json(newMember);
  } catch (error) {
    console.error("Error creating member:", error);
    return NextResponse.json({ error: "خطا در ایجاد عضو." }, { status: 500 });
  }
}
