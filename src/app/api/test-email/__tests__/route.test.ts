import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockRequireAuth, mockFetch } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockFetch: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAuth: mockRequireAuth }));
vi.stubGlobal("fetch", mockFetch);

import { POST } from "../route";

function makeRequest() {
  return new NextRequest("http://localhost/api/test-email", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "accessToken=admin-token" },
    body: JSON.stringify({ email: "qa@example.invalid" }),
  });
}

describe("POST /api/test-email", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ message: "sent" }) });
    vi.stubEnv("BASE_URL", "http://localhost:3000");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows Admin and forwards the authenticated cookie to the mail route", async () => {
    const response = await POST(makeRequest());

    expect(response.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3000/api/send-email",
      expect.objectContaining({
        headers: expect.objectContaining({ cookie: "accessToken=admin-token" }),
      })
    );
  });

  it("requires authentication before sending a test email", async () => {
    mockRequireAuth.mockResolvedValue(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each(["Branch", "Public"])("denies %s from sending a test email", async (role) => {
    mockRequireAuth.mockResolvedValue({ userId: "2", username: "limited", role });

    const response = await POST(makeRequest());

    expect(response.status).toBe(403);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
