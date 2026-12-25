// app/api/projects/[id]/route.ts
import { S3 } from "aws-sdk";
import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { prisma } from "@/lib/prisma"; // Adjust the import to your Prisma setup
import { localStorageOptions } from "@/lib/s3/localStorageOptions";

const s3 = new S3({
  ...localStorageOptions(),
  accessKeyId: process.env.LIARA_ACCESS_KEY,
  secretAccessKey: process.env.LIARA_SECRET_KEY,
  endpoint: process.env.LIARA_ENDPOINT,
});

const deleteFile = async (key: string) => {
  await s3
    .deleteObject({
      Bucket: process.env.LIARA_BUCKET_NAME!,
      Key: key,
    })
    .promise();
};

export async function PUT(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== "Admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const params = await props.params;
  try {
    const formData = await request.formData();
    const projectId = parseInt(params.id);

    // Validate existing project
    const existingProject = await prisma.projects.findUnique({
      where: { ProjectID: projectId },
      include: { ProjectMedia: true },
    });

    if (!existingProject) {
      return NextResponse.json({ error: "پروژه پیدا نشد" }, { status: 404 });
    }

    // Handle slug uniqueness
    const newSlug = formData.get("slug") as string;
    if (newSlug !== existingProject.Slug) {
      const slugExists = await prisma.projects.findFirst({
        where: { Slug: newSlug },
      });
      if (slugExists) {
        return NextResponse.json({ error: "اسلاگ تکراری است" }, { status: 400 });
      }
    }

    // Update the uploadFile function in the PUT handler
    const uploadFile = async (file: File, folder: string): Promise<string> => {
      if (file.size > (folder === "videos" ? 50 : 2) * 1024 * 1024) {
        throw new Error(`حجم فایل از حد مجاز (${folder === "videos" ? 50 : 2} مگابایت) بیشتر است`);
      }

      const originalName = file.name.replace(/\s+/g, "-").replace(/[^a-zA-Z0-9-.]/g, "");
      const key = `projects/${newSlug}/${folder}/${Date.now()}_${originalName}`;

      await s3
        .putObject({
          Bucket: process.env.LIARA_BUCKET_NAME!,
          Key: key,
          Body: Buffer.from(await file.arrayBuffer()),
          ContentType: file.type,
        })
        .promise();

      return key;
    };

    // Handle main image
    let mainImageKey = formData.get("existingMainImage") as string;
    const newMainImage = formData.get("mainImage") as File | null;
    if (newMainImage) {
      // Delete old image if it's being replaced
      if (mainImageKey) await deleteFile(mainImageKey);
      mainImageKey = await uploadFile(newMainImage, "main");
    }

    // Handle detail images
    const existingDetails = formData.getAll("existingDetailImages") as string[];
    const existingDetailsSet = new Set(existingDetails);
    const newDetails = formData.getAll("detailImages") as File[];

    // Upload new detail images
    const uploadedDetailKeys = await Promise.all(
      newDetails.map((file) => uploadFile(file, "details"))
    );

    // Find removed detail images
    const removedDetails = existingProject.ProjectMedia.reduce((acc: string[], m) => {
      if (m.MediaType === "image" && !existingDetailsSet.has(m.MediaURL)) {
        acc.push(m.MediaURL);
      }
      return acc;
    }, []);

    // Handle videos
    const existingVideos = formData.getAll("existingVideos") as string[];
    const existingVideosSet = new Set(existingVideos);
    const newVideos = formData.getAll("videos") as File[];

    // Upload new videos
    const uploadedVideoKeys = await Promise.all(
      newVideos.map((file) => uploadFile(file, "videos"))
    );

    // Find removed videos
    const removedVideos = existingProject.ProjectMedia.reduce((acc: string[], m) => {
      if (m.MediaType === "video" && !existingVideosSet.has(m.MediaURL)) {
        acc.push(m.MediaURL);
      }
      return acc;
    }, []);

    // Update project
    const updatedProject = await prisma.projects.update({
      where: { ProjectID: projectId },
      data: {
        Title: formData.get("title") as string,
        Description: formData.get("description") as string,
        Slug: newSlug,
        IsActive: formData.get("isActive") === "true",
        Main_img_URL: mainImageKey,
        date: formData.get("date") as string,
        city: formData.get("city") as string,
      },
    });

    // Update media relationships and delete removed files in parallel
    await Promise.all([
      prisma.projectMedia.deleteMany({
        where: {
          MediaURL: { in: [...removedDetails, ...removedVideos] },
        },
      }),
      ...removedDetails.map((key) => deleteFile(key)),
      ...removedVideos.map((key) => deleteFile(key)),
    ]);

    // Create new media entries
    await prisma.projectMedia.createMany({
      data: [
        ...uploadedDetailKeys.map((MediaURL) => ({
          ProjectID: projectId,
          MediaType: "image",
          MediaURL,
        })),
        ...uploadedVideoKeys.map((MediaURL) => ({
          ProjectID: projectId,
          MediaType: "video",
          MediaURL,
        })),
      ],
    });

    revalidateTag(TAGS.projects, { expire: 0 });
    revalidateTag(TAGS.sitemap, { expire: 0 });
    return NextResponse.json(updatedProject, { status: 200 });
  } catch (error) {
    console.error("Error updating project:", error);
    return NextResponse.json({ error: error || "خطا در به روز رسانی پروژه" }, { status: 500 });
  }
}

// Also add GET handler for fetching project data
export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const project = await prisma.projects.findUnique({
      where: { ProjectID: parseInt(params.id) },
      include: { ProjectMedia: true },
    });

    if (!project) {
      return NextResponse.json({ error: "پروژه پیدا نشد" }, { status: 404 });
    }

    return NextResponse.json(
      {
        project,
        media: project.ProjectMedia,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching project:", error);
    return NextResponse.json({ error: "خطا در دریافت اطلاعات پروژه" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  if (auth.role !== "Admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const params = await props.params;
  try {
    const projectId = parseInt(params.id);

    // Validate existing project
    const existingProject = await prisma.projects.findUnique({
      where: { ProjectID: projectId },
      include: { ProjectMedia: true },
    });

    if (!existingProject) {
      return NextResponse.json({ error: "پروژه پیدا نشد" }, { status: 404 });
    }

    // Get project slug for directory structure
    const projectSlug = existingProject.Slug;
    const s3Prefix = `projects/${projectSlug}/`;

    // Helper function to delete all files in a directory
    const deleteDirectoryContents = async (folder: string) => {
      let continuationToken: string | undefined;
      const allObjects: S3.Object[] = [];

      do {
        const listParams: S3.ListObjectsV2Request = {
          Bucket: process.env.LIARA_BUCKET_NAME!,
          Prefix: `${s3Prefix}${folder}/`,
          ContinuationToken: continuationToken,
        };

        const listResult = await s3.listObjectsV2(listParams).promise();
        allObjects.push(...(listResult.Contents || []));
        continuationToken = listResult.NextContinuationToken;
      } while (continuationToken);

      if (allObjects.length > 0) {
        const deleteParams: S3.DeleteObjectsRequest = {
          Bucket: process.env.LIARA_BUCKET_NAME!,
          Delete: {
            Objects: allObjects.map((obj) => ({ Key: obj.Key! })),
          },
        };

        await s3.deleteObjects(deleteParams).promise();
      }
    };

    // Delete files from all project directories
    await Promise.allSettled([
      deleteDirectoryContents("main"),
      deleteDirectoryContents("details"),
      deleteDirectoryContents("videos"),
    ]);

    // Delete database records
    await prisma.projectMedia.deleteMany({
      where: { ProjectID: projectId },
    });

    await prisma.projects.delete({
      where: { ProjectID: projectId },
    });

    revalidateTag(TAGS.projects, { expire: 0 });
    revalidateTag(TAGS.sitemap, { expire: 0 });
    return NextResponse.json(
      { message: "پروژه و تمام فایل های مرتبط با موفقیت حذف شدند" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error deleting project:", error);
    return NextResponse.json({ error: error || "خطا در حذف پروژه" }, { status: 500 });
  }
}
