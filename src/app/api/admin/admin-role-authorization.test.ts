import { beforeEach, describe, expect, it, vi } from "vitest";

const context = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  prisma: {
    faqDetails: {
      findMany: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    members: { findMany: vi.fn() },
    blogs: { findMany: vi.fn() },
    projects: { findMany: vi.fn() },
    product: { update: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ requireAuth: context.requireAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: context.prisma }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

import { DELETE as deleteFaq, GET as getFaq, PUT as updateFaq } from "./faqs/[id]/route";
import { GET as getFaqs, POST as createFaq } from "./faqs/route";
import { GET as getAdminPages } from "./pages/route";
import { PATCH as updateProductAmountLimits } from "./products/[productId]/amount-limits/route";

const faqParams = { params: Promise.resolve({ id: "1" }) };
const productParams = { params: Promise.resolve({ productId: "1" }) };
const faq = {
  FaqDetailsid: 1,
  Q: "Question",
  A: "Answer",
  Available: true,
  InsertDate: new Date(),
  ModifyDate: new Date(),
};

const protectedActions = [
  {
    name: "list FAQs",
    invoke: () => getFaqs(),
    databaseCall: context.prisma.faqDetails.findMany,
  },
  {
    name: "create an FAQ",
    invoke: () =>
      createFaq(
        new Request("http://localhost/api/admin/faqs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ Q: "Question", A: "Answer" }),
        }) as never
      ),
    databaseCall: context.prisma.faqDetails.create,
  },
  {
    name: "read an FAQ",
    invoke: () => getFaq(new Request("http://localhost/api/admin/faqs/1") as never, faqParams),
    databaseCall: context.prisma.faqDetails.findUnique,
  },
  {
    name: "update an FAQ",
    invoke: () =>
      updateFaq(
        new Request("http://localhost/api/admin/faqs/1", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ Q: "Changed question" }),
        }) as never,
        faqParams
      ),
    databaseCall: context.prisma.faqDetails.findUnique,
  },
  {
    name: "delete an FAQ",
    invoke: () =>
      deleteFaq(
        new Request("http://localhost/api/admin/faqs/1", { method: "DELETE" }) as never,
        faqParams
      ),
    databaseCall: context.prisma.faqDetails.findUnique,
  },
  {
    name: "read page-manager metadata",
    invoke: () => getAdminPages(),
    databaseCall: context.prisma.blogs.findMany,
  },
  {
    name: "change product order limits",
    invoke: () =>
      updateProductAmountLimits(
        new Request("http://localhost/api/admin/products/1/amount-limits", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ minimum_amount: 1, maximum_amount: 10 }),
        }) as never,
        productParams
      ),
    databaseCall: context.prisma.product.update,
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  context.requireAuth.mockResolvedValue({ userId: "22", username: "qa-user", role: "Public" });
  context.prisma.faqDetails.findMany.mockResolvedValue([]);
  context.prisma.faqDetails.create.mockResolvedValue(faq);
  context.prisma.faqDetails.findUnique.mockResolvedValue(faq);
  context.prisma.faqDetails.update.mockResolvedValue(faq);
  context.prisma.faqDetails.delete.mockResolvedValue(faq);
  context.prisma.members.findMany.mockResolvedValue([]);
  context.prisma.blogs.findMany.mockResolvedValue([]);
  context.prisma.projects.findMany.mockResolvedValue([]);
  context.prisma.product.update.mockResolvedValue({ ProductId: 1 });
});

describe("admin-only API authorization", () => {
  for (const action of protectedActions) {
    for (const role of ["Public", "Branch"]) {
      it(`rejects ${action.name} for ${role} before database access`, async () => {
        context.requireAuth.mockResolvedValue({ userId: "22", username: "qa-user", role });

        const response = await action.invoke();

        expect(response.status).toBe(403);
        expect(action.databaseCall).not.toHaveBeenCalled();
      });
    }
  }

  it("allows Admin to create an FAQ", async () => {
    context.requireAuth.mockResolvedValue({ userId: "1", username: "qa-admin", role: "Admin" });

    const response = await protectedActions[1].invoke();

    expect(response.status).toBe(201);
    expect(context.prisma.faqDetails.create).toHaveBeenCalledOnce();
  });
});
