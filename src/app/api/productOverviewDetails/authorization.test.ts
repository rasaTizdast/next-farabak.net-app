import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, db } = vi.hoisted(() => ({
  auth: vi.fn(),
  db: {
    details_ProductOverviewDetails: {
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    master_ProductOverviewDetails: {
      findUnique: vi.fn().mockResolvedValue(null),
      delete: vi.fn(),
    },
  },
}));
vi.mock("@/lib/auth", () => ({ requireAuth: auth }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("aws-sdk", () => ({ S3: vi.fn().mockImplementation(function () {}) }));

import { DELETE } from "./delete/[id]/route";
import { POST } from "./route";
import { PUT } from "./update/route";

describe("overview detail mutation authorization", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["anonymous", "Public", "Branch"])("rejects %s before accessing data", async (role) => {
    auth.mockResolvedValue(
      role === "anonymous"
        ? NextResponse.json({ error: "Unauthorized" }, { status: 401 })
        : { role }
    );
    const post = await POST(
      new NextRequest("http://localhost/api/productOverviewDetails", {
        method: "POST",
        body: JSON.stringify([{ ProductOverviewDetailsId: 1, ProductId: 1, ProductName: "test" }]),
      })
    );
    const put = await PUT(
      new Request("http://localhost/api/productOverviewDetails/update", {
        method: "PUT",
        body: JSON.stringify({ productId: 1, selectedDetails: [], ProductName: "test" }),
      })
    );
    const del = await DELETE(
      new Request("http://localhost/api/productOverviewDetails/delete/1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "1" }) }
    );
    const expected = role === "anonymous" ? 401 : 403;
    expect([post.status, put.status, del.status]).toEqual([expected, expected, expected]);
    expect(db.details_ProductOverviewDetails.createMany).not.toHaveBeenCalled();
    expect(db.details_ProductOverviewDetails.findMany).not.toHaveBeenCalled();
    expect(db.master_ProductOverviewDetails.findUnique).not.toHaveBeenCalled();
  });
});
