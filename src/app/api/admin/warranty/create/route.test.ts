import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, requireAuth } = vi.hoisted(() => ({
  prisma: {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    branch: { findFirst: vi.fn() },
    branchproduct: { findFirst: vi.fn(), update: vi.fn() },
    invoice: { findUnique: vi.fn() },
    invoice_Details: { findUnique: vi.fn() },
    warranty: { findFirst: vi.fn(), create: vi.fn() },
  },
  requireAuth: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth }));
vi.mock("@/lib/prisma", () => ({ prisma }));

import { POST } from "./route";

function submit(dontReduceStock: boolean) {
  return POST(
    new Request("http://localhost/test", {
      method: "POST",
      body: JSON.stringify({
        invoiceId: "11",
        invoiceDetailId: "21",
        productId: "31",
        warrantyData: {
          branchId: 4,
          warrantycode: "test-code",
          startdate: "2026-01-01",
          expirydate: "2099-01-01",
          dontReduceStock,
        },
      }),
    })
  );
}

describe("standalone warranty creation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireAuth.mockResolvedValue({ userId: 7, role: "Admin" });
    prisma.invoice.findUnique.mockResolvedValue({ Invoiceid: 11, UserId: 7 });
    prisma.branchproduct.findFirst.mockResolvedValue({ branchproductid: 1, quantity: 5 });
    prisma.warranty.create.mockResolvedValue({ warrantyid: 1 });
    prisma.$transaction.mockResolvedValue([{ warrantyid: 1 }]);
  });

  it.each([
    { name: "a line from another invoice", Invoiceid: 12, ProductId: 31, dontReduceStock: false },
    { name: "a line for a different product", Invoiceid: 11, ProductId: 32, dontReduceStock: true },
  ])("rejects $name before checking inventory or writing", async (line) => {
    prisma.invoice_Details.findUnique.mockResolvedValue(line);
    prisma.$queryRaw.mockResolvedValue([{ count: BigInt(1) }]);

    const response = await submit(line.dontReduceStock);

    expect(response.status).toBe(400);
    expect(prisma.branchproduct.findFirst).not.toHaveBeenCalled();
    expect(prisma.branchproduct.update).not.toHaveBeenCalled();
    expect(prisma.warranty.create).not.toHaveBeenCalled();
  });

  it("requires a Branch user to own the invoice or have a warranty on it", async () => {
    requireAuth.mockResolvedValue({ userId: 7, role: "Branch" });
    prisma.branch.findFirst.mockResolvedValue({ branchid: 4 });
    prisma.invoice.findUnique.mockResolvedValue({ Invoiceid: 11, UserId: 8 });
    prisma.invoice_Details.findUnique.mockResolvedValue({ Invoiceid: 11, ProductId: 31 });
    prisma.warranty.findFirst.mockResolvedValue(null);
    prisma.$queryRaw
      .mockResolvedValueOnce([{ branchid: 4, name: "Branch" }])
      .mockResolvedValue([{ count: BigInt(0) }]);

    const response = await submit(false);

    expect(response.status).toBe(403);
    expect(prisma.branchproduct.findFirst).not.toHaveBeenCalled();
    expect(prisma.branchproduct.update).not.toHaveBeenCalled();
    expect(prisma.warranty.create).not.toHaveBeenCalled();
  });
});
