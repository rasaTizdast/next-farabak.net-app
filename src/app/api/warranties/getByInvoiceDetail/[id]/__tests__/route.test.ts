import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockRequireAuth } = vi.hoisted(() => ({
  mockPrisma: {
    invoice_Details: { findFirst: vi.fn() },
    warranty: { findFirst: vi.fn() },
  },
  mockRequireAuth: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ requireAuth: mockRequireAuth }));

import { GET } from "../route";

function makeRequest() {
  return new Request("http://localhost/api/warranties/getByInvoiceDetail/1");
}

describe("GET /api/warranties/getByInvoiceDetail/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({ userId: "1", username: "test", role: "Public" });
    mockPrisma.invoice_Details.findFirst.mockResolvedValue({ Invoice: { UserId: 1 } });
  });

  it("returns warranty for valid invoice detail id", async () => {
    const mockWarranty = { warrantyid: 1, invoicedetailid: 1, warrantycode: "W-001" };
    mockPrisma.warranty.findFirst.mockResolvedValue(mockWarranty);

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: "1" }) });
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.warranty).toEqual(mockWarranty);
    expect(mockPrisma.warranty.findFirst).toHaveBeenCalledWith({
      where: { invoicedetailid: 1 },
    });
  });

  it("requires authentication", async () => {
    mockRequireAuth.mockResolvedValue(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: "1" }) });

    expect(res.status).toBe(401);
    expect(mockPrisma.invoice_Details.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.warranty.findFirst).not.toHaveBeenCalled();
  });

  it("does not expose another user's warranty", async () => {
    mockPrisma.invoice_Details.findFirst.mockResolvedValue({ Invoice: { UserId: 2 } });

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: "1" }) });

    expect(res.status).toBe(404);
    expect(mockPrisma.warranty.findFirst).not.toHaveBeenCalled();
  });

  it("allows Admin to read another user's warranty", async () => {
    mockRequireAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
    mockPrisma.invoice_Details.findFirst.mockResolvedValue({ Invoice: { UserId: 2 } });
    mockPrisma.warranty.findFirst.mockResolvedValue({ warrantyid: 2, warrantycode: "W-002" });

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: "1" }) });

    expect(res.status).toBe(200);
    expect((await res.json()).warranty).toEqual({ warrantyid: 2, warrantycode: "W-002" });
  });

  it("returns null warranty when not found", async () => {
    mockPrisma.warranty.findFirst.mockResolvedValue(null);

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: "999" }) });
    const json = await res.json();

    expect(json.warranty).toBeNull();
  });

  it("returns 400 for non-numeric id", async () => {
    const res = await GET(makeRequest(), { params: Promise.resolve({ id: "abc" }) });
    expect(res.status).toBe(400);

    const json = await res.json();
    expect(json.error).toBe("شناسه جزئیات فاکتور نامعتبر است");
  });

  it("returns 500 on prisma error", async () => {
    mockPrisma.warranty.findFirst.mockRejectedValue(new Error("DB error"));

    const res = await GET(makeRequest(), { params: Promise.resolve({ id: "1" }) });
    expect(res.status).toBe(500);
  });
});
