import { NextResponse } from "next/server";
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockAuth, mockPrisma, mockS3 } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {
    members: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      delete: vi.fn(),
    },
  },
  mockS3: {
    deleteObject: vi.fn().mockReturnValue({ promise: vi.fn().mockResolvedValue({}) }),
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ requireAuth: mockAuth }));
vi.mock("aws-sdk", () => ({
  S3: vi.fn().mockImplementation(function () {
    return mockS3;
  }),
}));

import { GET, DELETE } from "../route";

describe("GET /api/members/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
  });

  it("should return member by id", async () => {
    const mockMember = { Membersid: 1, Name: "Ali", Slug: "ali" };
    mockPrisma.members.findUnique.mockResolvedValue(mockMember);

    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ id: "1" }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual(mockMember);
  });

  it("should return 404 when member not found", async () => {
    mockPrisma.members.findUnique.mockResolvedValue(null);

    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ id: "999" }),
    });
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.message).toBe("Member not found");
  });

  it("should return 500 on error", async () => {
    mockPrisma.members.findUnique.mockRejectedValue(new Error("DB error"));

    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ id: "1" }),
    });
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.message).toBe("Internal server error");
  });
});

describe("DELETE /api/members/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
  });

  it("rejects Branch deletion before database or storage access", async () => {
    mockAuth.mockResolvedValue({ userId: "2", username: "branch", role: "Branch" });

    const res = await DELETE(new Request("http://localhost", { method: "DELETE" }), {
      params: Promise.resolve({ id: "1" }),
    });

    expect(res.status).toBe(403);
    expect(mockPrisma.members.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.members.delete).not.toHaveBeenCalled();
    expect(mockS3.deleteObject).not.toHaveBeenCalled();
  });

  it("rejects anonymous deletion before database or storage access", async () => {
    mockAuth.mockResolvedValue(new NextResponse(null, { status: 401 }));

    const res = await DELETE(new Request("http://localhost", { method: "DELETE" }), {
      params: Promise.resolve({ id: "1" }),
    });

    expect(res.status).toBe(401);
    expect(mockPrisma.members.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.members.delete).not.toHaveBeenCalled();
    expect(mockS3.deleteObject).not.toHaveBeenCalled();
  });

  it("should delete member with image", async () => {
    const member = { Membersid: 1, main_pic: "avatar.png" };
    mockPrisma.members.findFirst.mockResolvedValue(member);
    mockPrisma.members.delete.mockResolvedValue(member);

    const res = await DELETE(new Request("http://localhost", { method: "DELETE" }), {
      params: Promise.resolve({ id: "1" }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(mockS3.deleteObject).toHaveBeenCalled();
    expect(mockPrisma.members.delete).toHaveBeenCalled();
  });

  it("should delete member without image", async () => {
    const member = { Membersid: 1, main_pic: null };
    mockPrisma.members.findFirst.mockResolvedValue(member);
    mockPrisma.members.delete.mockResolvedValue(member);

    const res = await DELETE(new Request("http://localhost", { method: "DELETE" }), {
      params: Promise.resolve({ id: "1" }),
    });
    await res.json();

    expect(res.status).toBe(200);
    expect(mockS3.deleteObject).not.toHaveBeenCalled();
  });

  it("should return 404 when member not found", async () => {
    mockPrisma.members.findFirst.mockResolvedValue(null);

    const res = await DELETE(new Request("http://localhost", { method: "DELETE" }), {
      params: Promise.resolve({ id: "999" }),
    });
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("Member not found");
  });

  it("should return 500 on error", async () => {
    mockPrisma.members.findFirst.mockRejectedValue(new Error("DB error"));

    const res = await DELETE(new Request("http://localhost", { method: "DELETE" }), {
      params: Promise.resolve({ id: "1" }),
    });
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Error deleting member");
  });
});
