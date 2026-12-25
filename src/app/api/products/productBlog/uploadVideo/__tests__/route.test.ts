import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, getSignedUrl, findUnique, findMany } = vi.hoisted(() => ({
  auth: vi.fn(),
  getSignedUrl: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { product: { findUnique, findMany } } }));
vi.mock("aws-sdk", () => ({
  S3: vi.fn().mockImplementation(function () {
    return { getSignedUrlPromise: getSignedUrl };
  }),
}));

import { POST } from "../route";

describe("POST /api/products/productBlog/uploadVideo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
    getSignedUrl.mockResolvedValue("https://uploads.example.test/signed");
    findMany.mockResolvedValue([{ ProductId: 1 }]);
  });

  it("uses the product ID prefix for product video uploads", async () => {
    findUnique.mockResolvedValue({ Slug: "same-slug" });
    const req = new Request("http://localhost/api/products/productBlog/uploadVideo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        productId: 42,
        fileName: "same clip.mp4",
        contentType: "video/mp4",
      }),
    });

    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      uploadUrl: "https://uploads.example.test/signed",
      url: "productImages/_products/42/productBlogVideos/same-clip.mp4",
    });
    expect(getSignedUrl).toHaveBeenCalledWith(
      "putObject",
      expect.objectContaining({
        Key: "productImages/_products/42/productBlogVideos/same-clip.mp4",
      })
    );
  });

  it("returns a direct S3 upload URL without accepting video bytes", async () => {
    const req = new Request("http://localhost/api/products/productBlog/uploadVideo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug: "my-product",
        fileName: "demo clip.mp4",
        contentType: "video/mp4",
      }),
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      uploadUrl: "https://uploads.example.test/signed",
      url: "productImages/my-product/productBlogVideos/demo-clip.mp4",
    });
  });

  it("rejects an unauthenticated request before parsing its body", async () => {
    auth.mockResolvedValue(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
    const req = new Request("http://localhost/api/products/productBlog/uploadVideo", {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: "untrusted bytes",
    });

    const res = await POST(req);

    expect(res.status).toBe(401);
  });

  it("rejects non-video content types", async () => {
    const req = new Request("http://localhost/api/products/productBlog/uploadVideo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug: "my-product",
        fileName: "payload.bin",
        contentType: "application/octet-stream",
      }),
    });

    const res = await POST(req);

    expect(res.status).toBe(400);
  });
});
