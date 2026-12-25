// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { auth, mockPrisma, mockS3 } = vi.hoisted(() => ({
  auth: vi.fn(),
  mockPrisma: {
    members: {
      create: vi.fn(),
    },
  },
  mockS3: {
    putObject: vi.fn().mockReturnValue({ promise: vi.fn().mockResolvedValue({}) }),
  },
}));
vi.mock("@/lib/auth", () => ({ requireAuth: auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("aws-sdk", () => ({
  S3: vi.fn().mockImplementation(function () {
    return mockS3;
  }),
}));

import { POST } from "../route";

beforeEach(() => {
  auth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
});

function createFormData(fields: Record<string, string | File | null>): Request {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value instanceof File) {
      fd.append(key, value);
    } else if (value !== null) {
      fd.append(key, value);
    }
  }
  return new Request("http://localhost/api/members/create", {
    method: "POST",
    body: fd,
  });
}

describe("POST /api/members/create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.members.create.mockReset();
  });

  it.each([
    ["name", "x".repeat(21)],
    ["role", "x".repeat(21)],
    ["desc", `${"x".repeat(4000)} `],
    ["desc", `${"x".repeat(3999)}\n`],
    ["phone", "1".repeat(12)],
    ["slug", "x".repeat(501)],
    ["file", new File(["content"], `${"x".repeat(197)}.png`)],
    ["file", "avatar.png"],
    ["name", null],
    ["name", " "],
    ["role", new File(["invalid"], "role.txt")],
    ["phone", new File(["invalid"], "phone.txt")],
  ])(
    "rejects invalid %s before writing the member or uploading an image (case %#)",
    async (field, value) => {
      mockPrisma.members.create.mockResolvedValueOnce({ Membersid: 1 });
      const req = createFormData({
        name: "Ali",
        role: "Dev",
        desc: "Description",
        phone: "0912",
        slug: "ali",
        file: new File(["content"], "avatar.png", { type: "image/png" }),
        [field]: value,
      });

      const res = await POST(req);

      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ fields: { [field]: expect.any(String) } });
      expect(mockPrisma.members.create).not.toHaveBeenCalled();
      expect(mockS3.putObject).not.toHaveBeenCalled();
    }
  );

  it("should create member with file", async () => {
    const mockMember = { Membersid: 1, Name: "Ali", Role: "Dev", Slug: "ali" };
    mockPrisma.members.create.mockResolvedValue(mockMember);

    const file = new File(["content"], "avatar.png", { type: "image/png" });
    const req = createFormData({
      name: "Ali",
      role: "Dev",
      desc: "Description",
      phone: "0912",
      slug: "ali",
      file,
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual(mockMember);
    expect(mockPrisma.members.create).toHaveBeenCalled();
  });

  it("accepts Unicode code points up to the stored limits", async () => {
    mockPrisma.members.create.mockResolvedValueOnce({ Membersid: 1 });
    const name = "😀".repeat(20);
    const role = "x".repeat(20);
    const desc = "x".repeat(4000);
    const phone = "1".repeat(11);
    const slug = "x".repeat(500);
    const filename = `${"😀".repeat(196)}.png`;
    const req = createFormData({
      name,
      role,
      desc,
      phone,
      slug,
      file: new File(["content"], filename),
    });

    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mockPrisma.members.create).toHaveBeenCalledWith({
      data: {
        Name: name,
        Role: role,
        main_description: desc,
        phonenumber: phone,
        Slug: slug,
        main_pic: filename,
      },
    });
  });

  it("creates a member without a file or optional phone", async () => {
    const mockMember = { Membersid: 1, Name: "Ali", Role: "Dev", Slug: "ali" };
    mockPrisma.members.create.mockResolvedValue(mockMember);

    const req = createFormData({
      name: "Ali",
      role: "Dev",
      desc: "Description",
      slug: "ali",
      file: null,
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual(mockMember);
    expect(mockPrisma.members.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ phonenumber: null, main_pic: "" }),
    });
  });

  it("should return 500 on error", async () => {
    mockPrisma.members.create.mockRejectedValue(new Error("DB error"));

    const req = createFormData({
      name: "Ali",
      role: "Dev",
      desc: "Description",
      phone: "0912",
      slug: "ali",
      file: null,
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("خطا در ایجاد عضو.");
  });
});
