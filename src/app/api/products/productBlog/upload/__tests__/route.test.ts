import { NextResponse } from "next/server";
import { describe, it, expect, vi, beforeEach } from "vitest";

const { auth, mockPutObject, findUnique, findMany } = vi.hoisted(() => ({
  auth: vi.fn(),
  mockPutObject: vi.fn().mockReturnValue({ promise: vi.fn().mockResolvedValue({}) }),
  findUnique: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { product: { findUnique, findMany } } }));
vi.mock("aws-sdk", () => ({
  S3: vi.fn().mockImplementation(function () {
    return {
      putObject: mockPutObject,
    };
  }),
}));

import { POST } from "../route";

function multipartUploadRequest(options: {
  file?: { name: string; content: string };
  fields: Record<string, string>;
}) {
  const values = new Map<string, unknown>();
  if (options.file) {
    const bytes = Buffer.from(options.file.content);
    values.set("file", {
      name: options.file.name,
      size: bytes.byteLength,
      type: "image/png",
      arrayBuffer: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    });
  }

  for (const [name, value] of Object.entries(options.fields)) {
    values.set(name, value);
  }

  return {
    formData: async () => ({ get: (name: string) => values.get(name) ?? null }),
  } as unknown as Request;
}

describe("POST /api/products/productBlog/upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
  });

  it("rejects an unauthenticated request before parsing its body", async () => {
    auth.mockResolvedValue(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
    const req = new Request("http://localhost/api/products/productBlog/upload", {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: "untrusted bytes",
    });

    const res = await POST(req);

    expect(res.status).toBe(401);
  });

  it("should upload file successfully", async () => {
    findMany.mockResolvedValue([{ ProductId: 1 }]);
    const req = multipartUploadRequest({
      file: { name: "test.png", content: "test content" },
      fields: { slug: "my-product" },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.url).toContain("my-product");
    expect(mockPutObject).toHaveBeenCalled();
  });

  it("stores a product blog image inside the owning product ID prefix", async () => {
    findUnique.mockResolvedValue({ Slug: "same-slug" });
    const res = await POST(
      multipartUploadRequest({
        file: { name: "same.png", content: "test content" },
        fields: { productId: "42" },
      })
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      url: "productImages/_products/42/productBlog/same.png",
    });
    expect(mockPutObject).toHaveBeenCalledWith(
      expect.objectContaining({ Key: "productImages/_products/42/productBlog/same.png" })
    );
  });

  it("rejects slug-only uploads when multiple products share that slug", async () => {
    findMany.mockResolvedValue([{ ProductId: 1 }, { ProductId: 2 }]);
    const res = await POST(
      multipartUploadRequest({
        file: { name: "same.png", content: "test content" },
        fields: { slug: "shared-slug" },
      })
    );

    expect(res.status).toBe(409);
    expect(mockPutObject).not.toHaveBeenCalled();
  });

  it("should return 400 when no file provided", async () => {
    const req = multipartUploadRequest({
      fields: { slug: "my-product" },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("No file provided");
  });

  it("should return 400 when slug is missing", async () => {
    const req = multipartUploadRequest({
      file: { name: "test.png", content: "test content" },
      fields: {},
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Blog slug is required");
  });

  it("should return 500 on S3 upload error", async () => {
    mockPutObject.mockReturnValue({
      promise: vi.fn().mockRejectedValue(new Error("S3 error")),
    });

    findMany.mockResolvedValue([{ ProductId: 1 }]);
    const req = multipartUploadRequest({
      file: { name: "test.png", content: "test content" },
      fields: { slug: "my-product" },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Failed to upload file");
  });
});
