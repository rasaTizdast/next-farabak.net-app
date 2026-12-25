import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const context = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  deleteObject: vi.fn().mockReturnValue({ promise: vi.fn().mockResolvedValue({}) }),
  prisma: {
    members: { findFirst: vi.fn(), delete: vi.fn() },
    sliders: { findFirst: vi.fn(), delete: vi.fn() },
    showcase_products: { findUnique: vi.fn(), delete: vi.fn(), update: vi.fn() },
    productGrade: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ requireAuth: context.requireAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: context.prisma }));
vi.mock("aws-sdk", () => ({
  S3: class {
    deleteObject(...args: unknown[]) {
      return context.deleteObject(...args);
    }
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

import {
  DELETE as deleteShowcaseProduct,
  PATCH as updateShowcaseOrder,
} from "../landingPage/showcase_products/[id]/route";
import { DELETE as deleteSlider } from "../landingPage/sliders/[id]/route";
import { DELETE as deleteMember } from "../members/[id]/route";
import {
  DELETE as deleteGrade,
  PUT as updateGrade,
} from "../products/grades/grade/[gradeId]/route";
import { DELETE as deleteProductMedia } from "../products/productBlog/delete/route";

const gradeParams = { params: Promise.resolve({ gradeId: "5" }) };
const memberParams = { params: Promise.resolve({ id: "1" }) };
const sliderParams = { params: Promise.resolve({ id: "1" }) };
const showcaseParams = { params: Promise.resolve({ id: "1" }) };

const request = (method: string, body?: unknown) =>
  new Request("http://localhost/", {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
  });

const protectedMutations = [
  {
    name: "delete a member",
    invoke: () => deleteMember(request("DELETE"), memberParams),
    databaseCall: context.prisma.members.findFirst,
  },
  {
    name: "delete a landing slider",
    invoke: () => deleteSlider(request("DELETE"), sliderParams),
    databaseCall: context.prisma.sliders.findFirst,
  },
  {
    name: "delete a showcase product",
    invoke: () => deleteShowcaseProduct(request("DELETE"), showcaseParams),
    databaseCall: context.prisma.showcase_products.findUnique,
  },
  {
    name: "reorder a showcase product",
    invoke: () => updateShowcaseOrder(request("PATCH", { order: 2 }), showcaseParams),
    databaseCall: context.prisma.showcase_products.update,
  },
  {
    name: "edit a product grade",
    invoke: () =>
      updateGrade(request("PUT", { grade: "A", price: 100 }) as NextRequest, gradeParams),
    databaseCall: context.prisma.productGrade.findUnique,
  },
  {
    name: "delete a product grade",
    invoke: () => deleteGrade(request("DELETE") as NextRequest, gradeParams),
    databaseCall: context.prisma.productGrade.findUnique,
  },
  {
    name: "delete product media",
    invoke: () => deleteProductMedia(request("DELETE", { key: "productImages/qa/file.png" })),
    databaseCall: context.deleteObject,
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  context.requireAuth.mockResolvedValue({ userId: "22", username: "qa-user", role: "Branch" });
  context.deleteObject.mockReturnValue({ promise: vi.fn().mockResolvedValue({}) });
  context.prisma.members.findFirst.mockResolvedValue({ Membersid: 1, main_pic: null });
  context.prisma.members.delete.mockResolvedValue({ Membersid: 1 });
  context.prisma.sliders.findFirst.mockResolvedValue({ id: 1, image_URL: null });
  context.prisma.sliders.delete.mockResolvedValue({ id: 1 });
  context.prisma.showcase_products.delete.mockResolvedValue({ id: 1 });
  context.prisma.showcase_products.update.mockResolvedValue({ id: 1, order: 2 });
  context.prisma.productGrade.findUnique.mockResolvedValue({ ProductGradeId: 5, ProductId: 1 });
  context.prisma.productGrade.findFirst.mockResolvedValue(null);
  context.prisma.productGrade.update.mockResolvedValue({ ProductGradeId: 5 });
  context.prisma.productGrade.delete.mockResolvedValue({ ProductGradeId: 5 });
});

describe("legacy admin mutation authorization", () => {
  for (const mutation of protectedMutations) {
    for (const role of ["Public", "Branch"]) {
      it(`rejects ${role} attempting to ${mutation.name} before side effects`, async () => {
        context.requireAuth.mockResolvedValue({ userId: "22", username: "qa-user", role });

        const response = await mutation.invoke();

        expect(response.status).toBe(403);
        expect(mutation.databaseCall).not.toHaveBeenCalled();
        expect(context.deleteObject).not.toHaveBeenCalled();
      });
    }
  }
});
