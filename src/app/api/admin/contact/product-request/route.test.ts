import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireAuth } = vi.hoisted(() => ({ requireAuth: vi.fn() }));

vi.mock("@/lib/auth", () => ({ requireAuth }));

import { POST } from "./route";

const unavailableResponse = {
  code: "PRODUCT_REQUEST_UNAVAILABLE",
  error: "ثبت درخواست محصول در سامانه فعال نیست. لطفاً با مدیر سیستم تماس بگیرید.",
};

function makeRequest() {
  return new Request("http://localhost/api/admin/contact/product-request", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ productId: 1, quantity: 2 }),
  });
}

describe("POST /api/admin/contact/product-request", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the authentication response without revealing availability", async () => {
    const authResponse = NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    requireAuth.mockResolvedValue(authResponse);

    const response = await POST(makeRequest());

    expect(response).toBe(authResponse);
  });

  it.each(["Admin", "Public"] as const)("rejects the %s role", async (role) => {
    requireAuth.mockResolvedValue({ role, userId: 41 });

    const response = await POST(makeRequest());

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "دسترسی غیرمجاز" });
  });

  it("returns the explicit unavailable response to Branch without claiming delivery", async () => {
    requireAuth.mockResolvedValue({ role: "Branch", userId: 41 });

    const response = await POST(makeRequest());

    expect(response.status).toBe(501);
    await expect(response.json()).resolves.toEqual(unavailableResponse);
    expect(requireAuth).toHaveBeenCalledOnce();
  });
});
