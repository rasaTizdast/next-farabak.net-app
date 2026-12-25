import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeApiRequest } from "@/test/api-test-utils";

const ctx = await vi.hoisted(async () => {
  const { createApiTestContext } = await import("@/test/api-test-utils");
  process.env.JWT_SECRET = "test-secret";
  return createApiTestContext({
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    client: { findUnique: vi.fn() },
  });
});

vi.mock("next/headers", () => ctx.mockNextHeaders());
vi.mock("jose", () => ctx.mockJose());
vi.mock("@/lib/prisma", () => ctx.mockPrismaModule());

import { DELETE, PUT } from "./[branchId]/route";
import { POST } from "./route";

const query = ctx.mockPrisma.$queryRaw as ReturnType<typeof vi.fn>;
const transaction = ctx.mockPrisma.$transaction as ReturnType<typeof vi.fn>;
const findCurrentUser = (ctx.mockPrisma.client as { findUnique: ReturnType<typeof vi.fn> })
  .findUnique;
const params = () => ({ params: Promise.resolve({ branchId: "16" }) });
const body = { userId: 41, name: "QA branch", location: "QA16" };

function setupActiveAuth(role = "Admin") {
  ctx.setupAuth(role, { authVersion: 0 });
  findCurrentUser.mockResolvedValue({ UserID: 1, Role: role, AuthVersion: 0 });
}

beforeEach(() => {
  ctx.resetAll();
  query.mockReset();
  transaction.mockReset();
  findCurrentUser.mockReset();
  query.mockResolvedValue([]);
  transaction.mockImplementation(async (callback: (tx: { $queryRaw: typeof query }) => unknown) =>
    callback({ $queryRaw: query })
  );
});

describe("branch management authorization", () => {
  for (const role of ["Public", "Branch", "Dealer"]) {
    it.each(["create", "update", "delete"])(
      `rejects ${role} %s before database access`,
      async (operation) => {
        setupActiveAuth(role);
        const response =
          operation === "create"
            ? await POST(makeApiRequest("POST", "http://localhost/api/admin/branches", body))
            : operation === "update"
              ? await PUT(
                  makeApiRequest("PUT", "http://localhost/api/admin/branches/16", body),
                  params()
                )
              : await DELETE(
                  makeApiRequest("DELETE", "http://localhost/api/admin/branches/16"),
                  params()
                );
        expect(response.status).toBe(403);
        expect(query).not.toHaveBeenCalled();
      }
    );
  }

  it("allows an administrator to create a branch", async () => {
    setupActiveAuth();
    query
      .mockResolvedValueOnce([{ UserID: 41 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ branchid: 16, ...body }])
      .mockResolvedValueOnce([]);
    const response = await POST(
      makeApiRequest("POST", "http://localhost/api/admin/branches", body)
    );
    expect(response.status).toBe(201);
  });

  it("allows an administrator to update a branch", async () => {
    setupActiveAuth();
    query
      .mockResolvedValueOnce([{ branchid: 16 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ branchid: 16, ...body }]);
    const response = await PUT(
      makeApiRequest("PUT", "http://localhost/api/admin/branches/16", body),
      params()
    );
    expect(response.status).toBe(200);
  });

  it("allows an administrator to delete a branch", async () => {
    setupActiveAuth();
    query
      .mockResolvedValueOnce([{ branchid: 16, UserID: 41 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0 }])
      .mockResolvedValueOnce([]);
    const response = await DELETE(
      makeApiRequest("DELETE", "http://localhost/api/admin/branches/16"),
      params()
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(transaction).toHaveBeenCalledOnce();
  });
});
