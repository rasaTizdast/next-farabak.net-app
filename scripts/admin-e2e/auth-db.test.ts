import { randomBytes, randomUUID } from "node:crypto";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { jwtVerify } from "jose";
import { NextRequest, NextResponse } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { openOwnedDatabase } from "./owned-db.mjs";

const cookieContext = vi.hoisted(() => ({ accessToken: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "accessToken" ? { value: cookieContext.accessToken } : undefined,
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

const runId = process.env.ADMIN_E2E_RUN_ID;
const workerId = process.env.ADMIN_E2E_WORKER_ID;
const databaseUrl = process.env.DATABASE_URL;
const databasePort = process.env.ADMIN_E2E_DATABASE_PORT;
const databaseDirectory = process.env.ADMIN_E2E_DATA_DIRECTORY;
const tokenSecret = randomBytes(32).toString("hex");
const refreshSecret = randomBytes(32).toString("hex");
const password = randomBytes(16).toString("hex");
const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
const usernames = { Admin: `qa_a_${suffix}`, Branch: `qa_b_${suffix}`, Public: `qa_p_${suffix}` };
const fixtureIds: Array<{ userId: number; passwordId: number }> = [];
let db: PrismaClient;
let appDb: PrismaClient;
let login: typeof import("../../src/app/api/auth/login/route").POST;
let refresh: typeof import("../../src/app/api/auth/refresh-token/route").POST;
let promoteUser: typeof import("../../src/app/api/admin/users/route").POST;
let demoteAdmin: typeof import("../../src/app/api/admin/users/admins/route").POST;
let contactSubmissionList: typeof import("../../src/app/api/admin/contact-submissions/route").GET;
let proxy: typeof import("../../src/proxy").proxy;
let warehouseList: typeof import("../../src/app/api/admin/warehouses/route").GET;
let warehouseCreate: typeof import("../../src/app/api/admin/warehouses/route").POST;
let warehouseGet: typeof import("../../src/app/api/admin/warehouses/[warehouseId]/route").GET;
let warehouseUpdate: typeof import("../../src/app/api/admin/warehouses/[warehouseId]/route").PUT;
let warehouseDelete: typeof import("../../src/app/api/admin/warehouses/[warehouseId]/route").DELETE;
let listWarehouseProducts: typeof import("../../src/app/api/admin/warehouses/[warehouseId]/products/route").GET;
let addWarehouseProduct: typeof import("../../src/app/api/admin/warehouses/[warehouseId]/products/route").POST;
let updateWarehouseProduct: typeof import("../../src/app/api/admin/warehouses/[warehouseId]/products/[productId]/route").PUT;
let deleteWarehouseProduct: typeof import("../../src/app/api/admin/warehouses/[warehouseId]/products/[productId]/route").DELETE;
let warehouseQuantity: typeof import("../../src/app/api/admin/warehouses/product-quantity/[productId]/route").GET;
let listBranchProducts: typeof import("../../src/app/api/admin/branches/[branchId]/products/route").GET;
let addBranchProduct: typeof import("../../src/app/api/admin/branches/[branchId]/products/route").POST;
let updateBranchProduct: typeof import("../../src/app/api/admin/branches/[branchId]/products/[productId]/route").PUT;
let deleteBranchProduct: typeof import("../../src/app/api/admin/branches/[branchId]/products/[productId]/route").DELETE;
let branchDetail: typeof import("../../src/app/api/admin/branches/[branchId]/route").GET;
let deleteBranch: typeof import("../../src/app/api/admin/branches/[branchId]/route").DELETE;
let branchInvoices: typeof import("../../src/app/api/admin/branches/[branchId]/invoices/route").GET;
let branchList: typeof import("../../src/app/api/admin/branches/route").GET;
let createBranch: typeof import("../../src/app/api/admin/branches/route").POST;
let branchQuantity: typeof import("../../src/app/api/admin/branches/product-quantity/[productId]/route").GET;
let branchMy: typeof import("../../src/app/api/admin/branches/my/route").GET;
let branchCurrent: typeof import("../../src/app/api/admin/branches/current/route").GET;
let branchListSimple: typeof import("../../src/app/api/admin/branches/list/route").GET;
let branchProductSearch: typeof import("../../src/app/api/admin/products/[productId]/branches/route").GET;
let branchMyRequests: typeof import("../../src/app/api/admin/branches/my/requests/route").GET;
let branchMyStock: typeof import("../../src/app/api/admin/branches/my/stock/route").GET;
let branchMyInvoices: typeof import("../../src/app/api/admin/branches/my/invoices/route").GET;
let visibleBranchStock: typeof import("../../src/app/api/admin/branches/product-stock/route").GET;
let checkBranchInvoiceProduct: typeof import("../../src/app/api/admin/branches/check-product/route").GET;
let createInvoice: typeof import("../../src/app/api/admin/invoices/route").POST;
let updateInvoiceChecked: typeof import("../../src/app/api/admin/invoices/route").PATCH;
let deleteInvoice: typeof import("../../src/app/api/admin/invoices/route").DELETE;
let createCustomerInvoice: typeof import("../../src/app/api/invoice/route").POST;
let invoiceDetail: typeof import("../../src/app/api/admin/invoices/[invoiceId]/route").GET;
let createProductSpecs: typeof import("../../src/app/api/specs/route").POST;
let createProductOverview: typeof import("../../src/app/api/productOverview/route").POST;
let createProductFaqs: typeof import("../../src/app/api/faqs/route").POST;
let updateProductSpecs: typeof import("../../src/app/api/specs/update/route").POST;
let updateProductFaqs: typeof import("../../src/app/api/faqs/product/[id]/route").PUT;
let readProductFaqs: typeof import("../../src/app/api/faqs/product/[id]/route").GET;
let addOverviewAssociation: typeof import("../../src/app/api/productOverviewDetails/route").POST;
let updateOverviewAssociations: typeof import("../../src/app/api/productOverviewDetails/update/route").PUT;
let deleteOverviewDetail: typeof import("../../src/app/api/productOverviewDetails/delete/[id]/route").DELETE;
let createProductGrade: typeof import("../../src/app/api/products/grades/route").POST;
let updateProductGrade: typeof import("../../src/app/api/products/grades/[productId]/route").PUT;
let deleteProductGrade: typeof import("../../src/app/api/products/grades/[productId]/route").DELETE;
let updateProductQrCode: typeof import("../../src/app/api/products/qrCode/route").POST;
let deleteProductQrCode: typeof import("../../src/app/api/products/qrCode/route").DELETE;
let listAdminFaqs: typeof import("../../src/app/api/admin/faqs/route").GET;
let createAdminFaq: typeof import("../../src/app/api/admin/faqs/route").POST;
let readAdminFaq: typeof import("../../src/app/api/admin/faqs/[id]/route").GET;
let updateAdminFaq: typeof import("../../src/app/api/admin/faqs/[id]/route").PUT;
let deleteAdminFaq: typeof import("../../src/app/api/admin/faqs/[id]/route").DELETE;
let readAdminPageManager: typeof import("../../src/app/api/admin/pages/route").GET;
let updateProductAmountLimits: typeof import("../../src/app/api/admin/products/[productId]/amount-limits/route").PATCH;
let checkWarrantyStatus: typeof import("../../src/app/api/admin/warranty/check-status/route").POST;
let deleteMember: typeof import("../../src/app/api/members/[id]/route").DELETE;
let deleteSlider: typeof import("../../src/app/api/landingPage/sliders/[id]/route").DELETE;
let deleteShowcaseProduct: typeof import("../../src/app/api/landingPage/showcase_products/[id]/route").DELETE;
let updateShowcaseProduct: typeof import("../../src/app/api/landingPage/showcase_products/[id]/route").PATCH;
let updateExistingProductGrade: typeof import("../../src/app/api/products/grades/grade/[gradeId]/route").PUT;
let deleteExistingProductGrade: typeof import("../../src/app/api/products/grades/grade/[gradeId]/route").DELETE;
let checkWarrantyCode: typeof import("../../src/app/api/admin/warranty/check/route").POST;
let checkPublicWarranty: typeof import("../../src/app/api/public/warranty-check/route").POST;
let createWarranty: typeof import("../../src/app/api/admin/warranty/create/route").POST;
let updateWarranty: typeof import("../../src/app/api/admin/warranty/update/route").POST;
let deleteWarranty: typeof import("../../src/app/api/admin/warranty/delete/route").POST;
let warrantyByInvoiceDetail: typeof import("../../src/app/api/warranties/getByInvoiceDetail/[id]/route").GET;
let updateActivities: typeof import("../../src/app/api/activities/route").PUT;
let createProductRequest: typeof import("../../src/app/api/admin/contact/product-request/route").POST;
let createLegacyWarehouse: typeof import("../../src/app/api/warehouses/route").POST;
let addLegacyWarehouseProduct: typeof import("../../src/app/api/warehouses/products/route").POST;
let updateLegacyWarehouseProduct: typeof import("../../src/app/api/warehouses/products/route").PUT;

beforeAll(async () => {
  if (!databaseUrl || !runId || !workerId || !databasePort || !databaseDirectory)
    throw new Error("Explicit owned test database settings are required");
  db = await openOwnedDatabase({
    databaseUrl,
    port: databasePort,
    runId,
    workerId,
    dataDirectory: databaseDirectory,
  });
  process.env.JWT_SECRET = tokenSecret;
  process.env.REFRESH_TOKEN_SECRET = refreshSecret;
  const passwordHash = await bcrypt.hash(password, 4);
  for (const role of ["Admin", "Branch", "Public"] as const) {
    const user = await db.client.create({
      data: {
        Username: usernames[role],
        Role: role,
        Password: { create: { Password1: passwordHash, Active: true } },
      },
      select: { UserID: true, Password: { select: { PasswordId: true } } },
    });
    fixtureIds.push({ userId: user.UserID, passwordId: user.Password[0].PasswordId });
  }
  ({ prisma: appDb } = await import("../../src/lib/prisma"));
  ({ POST: login } = await import("../../src/app/api/auth/login/route"));
  ({ POST: refresh } = await import("../../src/app/api/auth/refresh-token/route"));
  ({ POST: promoteUser } = await import("../../src/app/api/admin/users/route"));
  ({ POST: demoteAdmin } = await import("../../src/app/api/admin/users/admins/route"));
  ({ GET: contactSubmissionList } =
    await import("../../src/app/api/admin/contact-submissions/route"));
  ({ proxy } = await import("../../src/proxy"));
  ({ GET: warehouseList, POST: warehouseCreate } =
    await import("../../src/app/api/admin/warehouses/route"));
  ({
    GET: warehouseGet,
    PUT: warehouseUpdate,
    DELETE: warehouseDelete,
  } = await import("../../src/app/api/admin/warehouses/[warehouseId]/route"));
  ({ GET: listWarehouseProducts, POST: addWarehouseProduct } =
    await import("../../src/app/api/admin/warehouses/[warehouseId]/products/route"));
  ({ PUT: updateWarehouseProduct, DELETE: deleteWarehouseProduct } =
    await import("../../src/app/api/admin/warehouses/[warehouseId]/products/[productId]/route"));
  ({ GET: warehouseQuantity } =
    await import("../../src/app/api/admin/warehouses/product-quantity/[productId]/route"));
  ({ GET: listBranchProducts, POST: addBranchProduct } =
    await import("../../src/app/api/admin/branches/[branchId]/products/route"));
  ({ PUT: updateBranchProduct, DELETE: deleteBranchProduct } =
    await import("../../src/app/api/admin/branches/[branchId]/products/[productId]/route"));
  ({ GET: branchDetail, DELETE: deleteBranch } =
    await import("../../src/app/api/admin/branches/[branchId]/route"));
  ({ GET: branchInvoices } =
    await import("../../src/app/api/admin/branches/[branchId]/invoices/route"));
  ({ GET: branchList, POST: createBranch } =
    await import("../../src/app/api/admin/branches/route"));
  ({ GET: branchQuantity } =
    await import("../../src/app/api/admin/branches/product-quantity/[productId]/route"));
  ({ GET: branchMy } = await import("../../src/app/api/admin/branches/my/route"));
  ({ GET: branchCurrent } = await import("../../src/app/api/admin/branches/current/route"));
  ({ GET: branchListSimple } = await import("../../src/app/api/admin/branches/list/route"));
  ({ GET: branchProductSearch } =
    await import("../../src/app/api/admin/products/[productId]/branches/route"));
  ({ GET: branchMyRequests } = await import("../../src/app/api/admin/branches/my/requests/route"));
  ({ GET: branchMyStock } = await import("../../src/app/api/admin/branches/my/stock/route"));
  ({ GET: branchMyInvoices } = await import("../../src/app/api/admin/branches/my/invoices/route"));
  ({ GET: visibleBranchStock } =
    await import("../../src/app/api/admin/branches/product-stock/route"));
  ({ GET: checkBranchInvoiceProduct } =
    await import("../../src/app/api/admin/branches/check-product/route"));
  ({
    POST: createInvoice,
    PATCH: updateInvoiceChecked,
    DELETE: deleteInvoice,
  } = await import("../../src/app/api/admin/invoices/route"));
  ({ POST: createCustomerInvoice } = await import("../../src/app/api/invoice/route"));
  ({ GET: invoiceDetail } = await import("../../src/app/api/admin/invoices/[invoiceId]/route"));
  ({ POST: createProductSpecs } = await import("../../src/app/api/specs/route"));
  ({ POST: createProductOverview } = await import("../../src/app/api/productOverview/route"));
  ({ POST: createProductFaqs } = await import("../../src/app/api/faqs/route"));
  ({ POST: addOverviewAssociation } =
    await import("../../src/app/api/productOverviewDetails/route"));
  ({ PUT: updateOverviewAssociations } =
    await import("../../src/app/api/productOverviewDetails/update/route"));
  ({ DELETE: deleteOverviewDetail } =
    await import("../../src/app/api/productOverviewDetails/delete/[id]/route"));
  ({ POST: updateProductSpecs } = await import("../../src/app/api/specs/update/route"));
  ({ PUT: updateProductFaqs, GET: readProductFaqs } =
    await import("../../src/app/api/faqs/product/[id]/route"));
  ({ POST: createProductGrade } = await import("../../src/app/api/products/grades/route"));
  ({ PUT: updateProductGrade, DELETE: deleteProductGrade } =
    await import("../../src/app/api/products/grades/[productId]/route"));
  ({ POST: updateProductQrCode, DELETE: deleteProductQrCode } =
    await import("../../src/app/api/products/qrCode/route"));
  ({ GET: listAdminFaqs, POST: createAdminFaq } =
    await import("../../src/app/api/admin/faqs/route"));
  ({
    GET: readAdminFaq,
    PUT: updateAdminFaq,
    DELETE: deleteAdminFaq,
  } = await import("../../src/app/api/admin/faqs/[id]/route"));
  ({ GET: readAdminPageManager } = await import("../../src/app/api/admin/pages/route"));
  ({ PATCH: updateProductAmountLimits } =
    await import("../../src/app/api/admin/products/[productId]/amount-limits/route"));
  ({ POST: checkWarrantyStatus } =
    await import("../../src/app/api/admin/warranty/check-status/route"));
  ({ DELETE: deleteMember } = await import("../../src/app/api/members/[id]/route"));
  ({ DELETE: deleteSlider } = await import("../../src/app/api/landingPage/sliders/[id]/route"));
  ({ DELETE: deleteShowcaseProduct, PATCH: updateShowcaseProduct } =
    await import("../../src/app/api/landingPage/showcase_products/[id]/route"));
  ({ PUT: updateExistingProductGrade, DELETE: deleteExistingProductGrade } =
    await import("../../src/app/api/products/grades/grade/[gradeId]/route"));
  ({ POST: checkWarrantyCode } = await import("../../src/app/api/admin/warranty/check/route"));
  ({ POST: checkPublicWarranty } = await import("../../src/app/api/public/warranty-check/route"));
  ({ POST: createWarranty } = await import("../../src/app/api/admin/warranty/create/route"));
  ({ POST: updateWarranty } = await import("../../src/app/api/admin/warranty/update/route"));
  ({ POST: deleteWarranty } = await import("../../src/app/api/admin/warranty/delete/route"));
  ({ GET: warrantyByInvoiceDetail } =
    await import("../../src/app/api/warranties/getByInvoiceDetail/[id]/route"));
  ({ PUT: updateActivities } = await import("../../src/app/api/activities/route"));
  ({ POST: createProductRequest } =
    await import("../../src/app/api/admin/contact/product-request/route"));
  ({ POST: createLegacyWarehouse } = await import("../../src/app/api/warehouses/route"));
  ({ POST: addLegacyWarehouseProduct, PUT: updateLegacyWarehouseProduct } =
    await import("../../src/app/api/warehouses/products/route"));
});

afterAll(async () => {
  if (db && fixtureIds.length) {
    await db.$transaction([
      db.password.deleteMany({
        where: { PasswordId: { in: fixtureIds.map((item) => item.passwordId) } },
      }),
      db.client.deleteMany({ where: { UserID: { in: fixtureIds.map((item) => item.userId) } } }),
    ]);
    expect(
      await db.client.count({ where: { UserID: { in: fixtureIds.map((item) => item.userId) } } })
    ).toBe(0);
    expect(
      await db.password.count({
        where: { PasswordId: { in: fixtureIds.map((item) => item.passwordId) } },
      })
    ).toBe(0);
  }
  await appDb?.$disconnect();
  await db?.$disconnect();
});

describe("database-backed login and refresh", () => {
  it.each(["Admin", "Branch", "Public"] as const)(
    "issues and refreshes %s login cookies with the correct access decision",
    async (role) => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      const refreshToken = (response as NextResponse).cookies.get("refreshToken")?.value;
      expect(refreshToken).toBeTruthy();
      const renewal = await refresh(
        new Request("http://localhost/api/auth/refresh-token", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: `refreshToken=${refreshToken}` },
          body: "{}",
        })
      );
      expect(renewal.status).toBe(200);
      const accessToken = renewal.cookies.get("accessToken")?.value;
      expect(accessToken).toBeTruthy();
      const { payload } = await jwtVerify(accessToken!, new TextEncoder().encode(tokenSecret));
      expect(payload).toMatchObject({ username: usernames[role], role });
      const request = new NextRequest("http://localhost/admin/products");
      request.cookies.set("refreshToken", refreshToken!);
      const result = await proxy(request);
      if (role === "Admin") expect(result.headers.get("x-middleware-next")).toBe("1");
      else
        expect(new URL(result.headers.get("location")!).pathname).toBe(
          role === "Branch" ? "/admin/branches/my" : "/dashboard"
        );
    }
  );

  it("rejects an incorrect password against the persisted account", async () => {
    const response = await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: usernames.Admin, password: "incorrect-password" }),
      })
    );
    expect(response.status).toBe(401);
  });

  it("revokes old access and refresh tokens immediately after an Admin role change", async () => {
    const targetUsername = `qa_revoke_${suffix}`;
    const target = await db.client.create({
      data: {
        Username: targetUsername,
        Role: "Public",
        Password: {
          create: {
            Password1: await bcrypt.hash(password, 4),
            Active: true,
          },
        },
      },
      select: {
        UserID: true,
        Password: { select: { PasswordId: true } },
      },
    });
    fixtureIds.push({ userId: target.UserID, passwordId: target.Password[0].PasswordId });

    const targetLogin = (await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: targetUsername, password }),
      })
    )) as NextResponse;
    expect(targetLogin.status).toBe(200);
    const oldAccessToken = targetLogin.cookies.get("accessToken")!.value;
    const oldRefreshToken = targetLogin.cookies.get("refreshToken")!.value;

    const adminLogin = (await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: usernames.Admin, password }),
      })
    )) as NextResponse;
    cookieContext.accessToken = adminLogin.cookies.get("accessToken")!.value;
    const promotion = await promoteUser(
      new Request("http://localhost/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: target.UserID }),
      })
    );
    expect(promotion.status).toBe(200);
    expect(
      await db.client.findUnique({
        where: { UserID: target.UserID },
        select: { Role: true, AuthVersion: true },
      })
    ).toEqual({ Role: "Admin", AuthVersion: 1 });

    cookieContext.accessToken = oldAccessToken;
    const protectedRead = await warehouseList(new Request("http://localhost/api/admin/warehouses"));
    expect(protectedRead.status).toBe(401);

    const staleRefresh = await refresh(
      new Request("http://localhost/api/auth/refresh-token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken: oldRefreshToken }),
      })
    );
    expect(staleRefresh.status).toBe(401);

    const pageRequest = new NextRequest("http://localhost/admin/products");
    pageRequest.cookies.set("accessToken", oldAccessToken);
    pageRequest.cookies.set("refreshToken", oldRefreshToken);
    const pageResponse = await proxy(pageRequest);
    expect(new URL(pageResponse.headers.get("location")!).pathname).toBe("/auth/login");
    expect(pageResponse.cookies.get("accessToken")?.value).toBe("");
    expect(pageResponse.cookies.get("refreshToken")?.value).toBe("");
    cookieContext.accessToken = "";
  });

  it("revokes an Admin session before the private contact inbox after demotion", async () => {
    const targetUsername = `qa_demote_${suffix}`;
    const target = await db.client.create({
      data: {
        Username: targetUsername,
        Role: "Admin",
        Password: {
          create: {
            Password1: await bcrypt.hash(password, 4),
            Active: true,
          },
        },
      },
      select: {
        UserID: true,
        Password: { select: { PasswordId: true } },
      },
    });
    fixtureIds.push({ userId: target.UserID, passwordId: target.Password[0].PasswordId });

    const targetLogin = (await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: targetUsername, password }),
      })
    )) as NextResponse;
    expect(targetLogin.status).toBe(200);
    const oldAccessToken = targetLogin.cookies.get("accessToken")!.value;
    const oldRefreshToken = targetLogin.cookies.get("refreshToken")!.value;

    const actorLogin = (await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: usernames.Admin, password }),
      })
    )) as NextResponse;
    try {
      cookieContext.accessToken = actorLogin.cookies.get("accessToken")!.value;
      const demotion = await demoteAdmin(
        new Request("http://localhost/api/admin/users/admins", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userId: target.UserID }),
        })
      );
      expect(demotion.status).toBe(200);
      expect(
        await db.client.findUnique({
          where: { UserID: target.UserID },
          select: { Role: true, AuthVersion: true },
        })
      ).toEqual({ Role: "Public", AuthVersion: 1 });

      cookieContext.accessToken = oldAccessToken;
      expect(
        (await contactSubmissionList(new Request("http://localhost/api/admin/contact-submissions")))
          .status
      ).toBe(401);
      expect(
        (await warehouseList(new Request("http://localhost/api/admin/warehouses"))).status
      ).toBe(401);
      expect(
        (
          await refresh(
            new Request("http://localhost/api/auth/refresh-token", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ refreshToken: oldRefreshToken }),
            })
          )
        ).status
      ).toBe(401);

      const pageRequest = new NextRequest("http://localhost/admin/contact-submissions");
      pageRequest.cookies.set("accessToken", oldAccessToken);
      pageRequest.cookies.set("refreshToken", oldRefreshToken);
      const pageResponse = await proxy(pageRequest);
      expect(new URL(pageResponse.headers.get("location")!).pathname).toBe("/auth/login");
      expect(pageResponse.cookies.get("accessToken")?.value).toBe("");
      expect(pageResponse.cookies.get("refreshToken")?.value).toBe("");
    } finally {
      cookieContext.accessToken = "";
    }
  });

  it("revokes branch access and refresh tokens when branch association promotes and demotes a user", async () => {
    const targetUsername = `qa_branch_rev_${suffix}`;
    const target = await db.client.create({
      data: {
        Username: targetUsername,
        Role: "Public",
        Password: {
          create: {
            Password1: await bcrypt.hash(password, 4),
            Active: true,
          },
        },
      },
      select: {
        UserID: true,
        Password: { select: { PasswordId: true } },
      },
    });
    fixtureIds.push({ userId: target.UserID, passwordId: target.Password[0].PasswordId });
    let branchId: number | undefined;

    const targetLogin = async () =>
      (await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: targetUsername, password }),
        })
      )) as NextResponse;
    const adminLogin = (await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: usernames.Admin, password }),
      })
    )) as NextResponse;

    try {
      const beforeBranch = await targetLogin();
      const oldPublicAccess = beforeBranch.cookies.get("accessToken")!.value;
      const oldPublicRefresh = beforeBranch.cookies.get("refreshToken")!.value;
      cookieContext.accessToken = adminLogin.cookies.get("accessToken")!.value;
      const created = await createBranch(
        new Request("http://localhost/api/admin/branches", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            userId: target.UserID,
            name: `qa_role_rev_${suffix}`,
            location: "test",
          }),
        })
      );
      expect(created.status).toBe(201);
      const createdBranch = (await created.json()) as { branchid: number };
      branchId = createdBranch.branchid;
      expect(
        await db.client.findUnique({
          where: { UserID: target.UserID },
          select: { Role: true, AuthVersion: true },
        })
      ).toEqual({ Role: "Branch", AuthVersion: 1 });

      cookieContext.accessToken = oldPublicAccess;
      expect(
        (await warehouseList(new Request("http://localhost/api/admin/warehouses"))).status
      ).toBe(401);
      expect(
        (
          await refresh(
            new Request("http://localhost/api/auth/refresh-token", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ refreshToken: oldPublicRefresh }),
            })
          )
        ).status
      ).toBe(401);

      const currentBranchLogin = await targetLogin();
      const branchAccess = currentBranchLogin.cookies.get("accessToken")!.value;
      const branchRefresh = currentBranchLogin.cookies.get("refreshToken")!.value;
      cookieContext.accessToken = adminLogin.cookies.get("accessToken")!.value;
      const removed = await deleteBranch(
        new Request(`http://localhost/api/admin/branches/${branchId}`, { method: "DELETE" }),
        { params: Promise.resolve({ branchId: String(branchId) }) }
      );
      expect(removed.status).toBe(200);
      expect(
        await db.client.findUnique({
          where: { UserID: target.UserID },
          select: { Role: true, AuthVersion: true },
        })
      ).toEqual({ Role: "Public", AuthVersion: 2 });

      cookieContext.accessToken = branchAccess;
      expect(
        (await warehouseList(new Request("http://localhost/api/admin/warehouses"))).status
      ).toBe(401);
      expect(
        (
          await refresh(
            new Request("http://localhost/api/auth/refresh-token", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ refreshToken: branchRefresh }),
            })
          )
        ).status
      ).toBe(401);

      const afterRemovalLogin = await targetLogin();
      cookieContext.accessToken = afterRemovalLogin.cookies.get("accessToken")!.value;
      const branchOnlyReads = [
        await branchMy(),
        await branchCurrent(),
        await branchListSimple(),
        await branchMyRequests(new NextRequest("http://localhost/api/admin/branches/my/requests")),
        await branchMyStock(
          new Request("http://localhost/api/admin/branches/my/stock?productId=1")
        ),
        await branchMyInvoices(new Request("http://localhost/api/admin/branches/my/invoices")),
        await visibleBranchStock(
          new Request("http://localhost/api/admin/branches/product-stock?productId=1")
        ),
      ];
      expect(branchOnlyReads.every(({ status }) => status >= 400)).toBe(true);
    } finally {
      cookieContext.accessToken = "";
      await db.branch.deleteMany({ where: { UserID: target.UserID } });
      if (branchId)
        expect(await db.branch.findUnique({ where: { branchid: branchId } })).toBeNull();
    }
  });

  it("denies Branch-only reads when a Branch-role user has no branch association", async () => {
    const targetUsername = `qa_branchless_${suffix}`;
    const target = await db.client.create({
      data: {
        Username: targetUsername,
        Role: "Branch",
        Password: {
          create: {
            Password1: await bcrypt.hash(password, 4),
            Active: true,
          },
        },
      },
      select: {
        UserID: true,
        Password: { select: { PasswordId: true } },
      },
    });
    fixtureIds.push({ userId: target.UserID, passwordId: target.Password[0].PasswordId });
    expect(await db.branch.count({ where: { UserID: target.UserID } })).toBe(0);

    const product = await db.product.create({ data: { Name: `qa_branchless_stock_${suffix}` } });
    const branches = await Promise.all(
      [fixtureIds[0].userId, fixtureIds[1].userId].map((userId, index) =>
        db.branch.create({
          data: {
            UserID: userId,
            name: `qa_branchless_visible_${index}_${suffix}`,
            location: "test",
          },
        })
      )
    );
    const branchIds = branches.map(({ branchid }) => branchid);
    await db.branchproduct.createMany({
      data: [
        { branchid: branchIds[0], ProductId: product.ProductId, quantity: 3 },
        { branchid: branchIds[1], ProductId: product.ProductId, quantity: 7 },
      ],
    });
    const invoice = await db.invoice.create({
      data: {
        UserId: target.UserID,
        Fullname: `qa_branchless_invoice_${suffix}`,
        Checked: false,
        TotalAmount: 50,
      },
    });
    await db.invoice_Details.create({
      data: {
        Invoiceid: invoice.Invoiceid,
        UserId: target.UserID,
        ProductId: product.ProductId,
        quantity: 1,
        price: 50,
        total_price: 50,
      },
    });

    const response = (await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: targetUsername, password }),
      })
    )) as NextResponse;
    expect(response.status).toBe(200);
    cookieContext.accessToken = response.cookies.get("accessToken")!.value;

    try {
      const reads = [
        await branchMy(),
        await branchCurrent(),
        await branchListSimple(),
        await branchMyRequests(new NextRequest("http://localhost/api/admin/branches/my/requests")),
        await branchMyStock(
          new Request("http://localhost/api/admin/branches/my/stock?productId=1")
        ),
        await branchMyInvoices(new Request("http://localhost/api/admin/branches/my/invoices")),
        await visibleBranchStock(
          new Request("http://localhost/api/admin/branches/product-stock?productId=1")
        ),
      ];
      expect(reads.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404, 404, 404]);

      const crossBranchSearch = await branchProductSearch(
        new Request(`http://localhost/api/admin/products/${product.ProductId}/branches`),
        { params: Promise.resolve({ productId: String(product.ProductId) }) }
      );
      expect.soft(crossBranchSearch.status).toBe(404);

      const ownInvoiceRead = await invoiceDetail(new Request("http://localhost/"), {
        params: Promise.resolve({ invoiceId: String(invoice.Invoiceid) }),
      });
      expect.soft(ownInvoiceRead.status).toBe(404);

      const invoiceStatusUpdate = await updateInvoiceChecked(
        new Request(`http://localhost/api/admin/invoices?id=${invoice.Invoiceid}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ checked: true }),
        })
      );
      expect.soft(invoiceStatusUpdate.status).toBe(404);
      expect(
        await db.invoice.findUnique({
          where: { Invoiceid: invoice.Invoiceid },
          select: { Checked: true },
        })
      ).toEqual({ Checked: false });
    } finally {
      cookieContext.accessToken = "";
      await db.invoice_Details.deleteMany({ where: { Invoiceid: invoice.Invoiceid } });
      await db.invoice.deleteMany({ where: { Invoiceid: invoice.Invoiceid } });
      expect(await db.invoice.count({ where: { Invoiceid: invoice.Invoiceid } })).toBe(0);
      await db.branchproduct.deleteMany({
        where: { ProductId: product.ProductId, branchid: { in: branchIds } },
      });
      await db.branch.deleteMany({ where: { branchid: { in: branchIds } } });
      expect(await db.branch.count({ where: { branchid: { in: branchIds } } })).toBe(0);
      await db.product.delete({ where: { ProductId: product.ProductId } });
      expect(await db.branchproduct.count({ where: { ProductId: product.ProductId } })).toBe(0);
    }
  });

  it("rolls back last-branch deletion when role revocation fails", async () => {
    const targetUsername = `qa_delete_atomic_${suffix}`;
    const target = await db.client.create({
      data: {
        Username: targetUsername,
        Role: "Branch",
        Password: {
          create: {
            Password1: await bcrypt.hash(password, 4),
            Active: true,
          },
        },
      },
      select: {
        UserID: true,
        Password: { select: { PasswordId: true } },
      },
    });
    fixtureIds.push({ userId: target.UserID, passwordId: target.Password[0].PasswordId });
    const branch = await db.branch.create({
      data: {
        UserID: target.UserID,
        name: `qa_delete_atomic_${suffix}`,
        location: "test",
      },
    });
    const triggerName = `qa_block_role_${suffix}`;
    const functionName = `qa_block_role_${suffix}`;

    try {
      await db.$executeRawUnsafe(`
        CREATE FUNCTION public.${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW."Role" = 'Public' THEN
            RAISE EXCEPTION 'isolated branch role update failure';
          END IF;
          RETURN NEW;
        END;
        $$
      `);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER ${triggerName} BEFORE UPDATE ON info."Client"
        FOR EACH ROW EXECUTE FUNCTION public.${functionName}()
      `);

      const adminLogin = (await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Admin, password }),
        })
      )) as NextResponse;
      expect(adminLogin.status).toBe(200);
      cookieContext.accessToken = adminLogin.cookies.get("accessToken")!.value;

      const response = await deleteBranch(
        new Request(`http://localhost/api/admin/branches/${branch.branchid}`, { method: "DELETE" }),
        { params: Promise.resolve({ branchId: String(branch.branchid) }) }
      );
      expect(response.status).toBe(500);
      expect(await db.branch.findUnique({ where: { branchid: branch.branchid } })).toMatchObject({
        branchid: branch.branchid,
        UserID: target.UserID,
        name: `qa_delete_atomic_${suffix}`,
      });
      expect(
        await db.client.findUnique({
          where: { UserID: target.UserID },
          select: { Role: true, AuthVersion: true },
        })
      ).toEqual({ Role: "Branch", AuthVersion: 0 });
    } finally {
      cookieContext.accessToken = "";
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON info."Client"`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${functionName}()`);
      await db.branch.deleteMany({ where: { branchid: branch.branchid } });
    }
  });

  it("rolls back Branch creation when the role and session update fails", async () => {
    const target = await db.client.findUniqueOrThrow({
      where: { UserID: fixtureIds[2].userId },
      select: { UserID: true, Role: true, AuthVersion: true },
    });
    expect(target).toEqual({ UserID: fixtureIds[2].userId, Role: "Public", AuthVersion: 0 });
    expect(await db.branch.count({ where: { UserID: target.UserID } })).toBe(0);

    const name = `qa_create_atomic_${suffix}`;
    const triggerName = `qa_create_role_${suffix}`;
    const functionName = `qa_create_role_${suffix}`;

    try {
      await db.$executeRawUnsafe(`
        CREATE FUNCTION public.${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW."Role" = 'Branch' THEN
            RAISE EXCEPTION 'isolated branch promotion failure';
          END IF;
          RETURN NEW;
        END;
        $$
      `);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER ${triggerName} BEFORE UPDATE ON info."Client"
        FOR EACH ROW EXECUTE FUNCTION public.${functionName}()
      `);

      const adminLogin = (await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Admin, password }),
        })
      )) as NextResponse;
      expect(adminLogin.status).toBe(200);
      cookieContext.accessToken = adminLogin.cookies.get("accessToken")!.value;

      const response = await createBranch(
        new Request("http://localhost/api/admin/branches", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userId: target.UserID, name, location: "test" }),
        })
      );
      expect(response.status).toBe(500);
      expect(await db.branch.findFirst({ where: { UserID: target.UserID, name } })).toBeNull();
      expect(
        await db.client.findUnique({
          where: { UserID: target.UserID },
          select: { Role: true, AuthVersion: true },
        })
      ).toEqual({ Role: "Public", AuthVersion: 0 });
    } finally {
      cookieContext.accessToken = "";
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON info."Client"`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${functionName}()`);
      await db.branch.deleteMany({ where: { UserID: target.UserID, name } });
      expect(await db.branch.findFirst({ where: { UserID: target.UserID, name } })).toBeNull();
    }
  });

  it("shows cross-branch product stock to an authenticated Branch user", async () => {
    const accounts = await Promise.all(
      ["A", "B"].map(async (label) => {
        const username = `qa_stock_${label}_${suffix}`;
        const account = await db.client.create({
          data: {
            Username: username,
            Role: "Branch",
            Password: {
              create: {
                Password1: await bcrypt.hash(password, 4),
                Active: true,
              },
            },
          },
          select: {
            UserID: true,
            Password: { select: { PasswordId: true } },
          },
        });
        fixtureIds.push({ userId: account.UserID, passwordId: account.Password[0].PasswordId });
        return { label, username, userId: account.UserID };
      })
    );

    let productId: number | undefined;
    const branchIds: number[] = [];
    try {
      const product = await db.product.create({ data: { Name: `qa_stock_${suffix}` } });
      productId = product.ProductId;
      const branches = await Promise.all(
        accounts.map(({ label, userId }) =>
          db.branch.create({
            data: {
              UserID: userId,
              name: `qa_stock_${label}_${suffix}`,
              location: "test",
            },
          })
        )
      );
      branchIds.push(...branches.map(({ branchid }) => branchid));
      await db.branchproduct.createMany({
        data: [
          { branchid: branches[0].branchid, ProductId: product.ProductId, quantity: 3 },
          { branchid: branches[1].branchid, ProductId: product.ProductId, quantity: 7 },
        ],
      });

      const branchLogin = (await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: accounts[0].username, password }),
        })
      )) as NextResponse;
      expect(branchLogin.status).toBe(200);
      cookieContext.accessToken = branchLogin.cookies.get("accessToken")!.value;

      const branchNames = await branchListSimple();
      expect(branchNames.status).toBe(200);
      const listedBranches = (await branchNames.json()) as Array<{
        branchid: number;
        name: string;
        location: string;
      }>;
      expect(
        listedBranches
          .filter(({ branchid }) => branchIds.includes(branchid))
          .map(({ branchid, name, location }) => ({ branchid, name, location }))
          .sort((left, right) => left.branchid - right.branchid)
      ).toEqual([
        { branchid: branches[0].branchid, name: branches[0].name, location: "test" },
        { branchid: branches[1].branchid, name: branches[1].name, location: "test" },
      ]);

      const response = await visibleBranchStock(
        new Request(
          `http://localhost/api/admin/branches/product-stock?productId=${product.ProductId}`
        )
      );
      expect(response.status).toBe(200);
      const rows = (await response.json()) as Array<{
        branchid: number;
        name: string;
        quantity: number;
      }>;
      expect(
        rows
          .filter(({ branchid }) => branchIds.includes(branchid))
          .map(({ branchid, name, quantity }) => ({ branchid, name, quantity }))
          .sort((left, right) => left.branchid - right.branchid)
      ).toEqual([
        { branchid: branches[0].branchid, name: branches[0].name, quantity: 3 },
        { branchid: branches[1].branchid, name: branches[1].name, quantity: 7 },
      ]);
    } finally {
      cookieContext.accessToken = "";
      if (branchIds.length > 0) {
        await db.branchproduct.deleteMany({ where: { branchid: { in: branchIds } } });
        await db.branch.deleteMany({ where: { branchid: { in: branchIds } } });
      }
      if (productId) {
        await db.product.delete({ where: { ProductId: productId } });
        expect(await db.branchproduct.count({ where: { ProductId: productId } })).toBe(0);
      }
    }
  });

  it("allows only administrators to create product specifications", async () => {
    const product = await db.product.create({ data: { Name: `qa_specs_${suffix}` } });
    try {
      const submit = () =>
        createProductSpecs(
          new NextRequest("http://localhost/api/specs", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify([
              {
                Name: "test",
                Title: "test",
                Description: "test",
                ProductId: product.ProductId,
                Available: true,
              },
            ]),
          })
        );
      cookieContext.accessToken = "";
      const anonymous = await submit();
      expect.soft(anonymous.status).toBe(401);
      for (const role of ["Public", "Branch"] as const) {
        const response = await login(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: usernames[role], password }),
          })
        );
        cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
        expect.soft((await submit()).status).toBe(403);
      }
      expect.soft(await db.productSpecs.count({ where: { ProductId: product.ProductId } })).toBe(0);
      const admin = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Admin, password }),
        })
      );
      cookieContext.accessToken = (admin as NextResponse).cookies.get("accessToken")!.value;
      expect((await submit()).status).toBe(200);
      expect(await db.productSpecs.count({ where: { ProductId: product.ProductId } })).toBe(1);
    } finally {
      const specs = await db.productSpecs.findMany({
        where: { ProductId: product.ProductId },
        select: { ProductSpecsId: true },
      });
      const ids = specs.map((item) => item.ProductSpecsId);
      await db.productSpecs.deleteMany({ where: { ProductSpecsId: { in: ids } } });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      expect(await db.productSpecs.count({ where: { ProductSpecsId: { in: ids } } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("allows only administrators to save product overviews and FAQs", async () => {
    const product = await db.product.create({ data: { Name: `qa_content_${suffix}` } });
    try {
      const overview = () =>
        createProductOverview(
          new NextRequest("http://localhost/api/productOverview", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              ProductId: product.ProductId,
              ProductName: "test",
              Features: ["test"],
            }),
          })
        );
      const faqs = () =>
        createProductFaqs(
          new NextRequest("http://localhost/api/faqs", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify([
              { ProductId: product.ProductId, Title: "test", Description: "test", Available: true },
            ]),
          })
        );
      cookieContext.accessToken = "";
      expect.soft((await overview()).status).toBe(401);
      expect.soft((await faqs()).status).toBe(401);
      for (const role of ["Public", "Branch"] as const) {
        const response = await login(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: usernames[role], password }),
          })
        );
        cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
        expect.soft((await overview()).status).toBe(403);
        expect.soft((await faqs()).status).toBe(403);
      }
      expect
        .soft(await db.productOverview.count({ where: { ProductId: product.ProductId } }))
        .toBe(0);
      expect.soft(await db.fAQs.count({ where: { ProductId: product.ProductId } })).toBe(0);
      const admin = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Admin, password }),
        })
      );
      cookieContext.accessToken = (admin as NextResponse).cookies.get("accessToken")!.value;
      expect((await overview()).status).toBe(200);
      expect((await faqs()).status).toBe(200);
      expect(await db.productOverview.count({ where: { ProductId: product.ProductId } })).toBe(1);
      expect(await db.fAQs.count({ where: { ProductId: product.ProductId } })).toBe(1);
    } finally {
      const overviews = await db.productOverview.findMany({
        where: { ProductId: product.ProductId },
        select: { ProductOverviewId: true },
      });
      const faqRows = await db.fAQs.findMany({
        where: { ProductId: product.ProductId },
        select: { FAQsId: true },
      });
      await db.productOverview.deleteMany({
        where: { ProductOverviewId: { in: overviews.map((row) => row.ProductOverviewId) } },
      });
      await db.fAQs.deleteMany({ where: { FAQsId: { in: faqRows.map((row) => row.FAQsId) } } });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      expect(await db.productOverview.count({ where: { ProductId: product.ProductId } })).toBe(0);
      expect(await db.fAQs.count({ where: { ProductId: product.ProductId } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it.each(["anonymous", "Public", "Branch"] as const)(
    "denies %s product specification and FAQ edits",
    async (role) => {
      const fixture = await db.$transaction(async (tx) => {
        const product = await tx.product.create({ data: { Name: `qa_edit_${role}_${suffix}` } });
        const spec = await tx.productSpecs.create({
          data: { ProductId: product.ProductId, Title: "original spec", Available: true },
        });
        const faq = await tx.fAQs.create({
          data: {
            ProductId: product.ProductId,
            Title: "original faq",
            Description: "original answer",
            Available: true,
          },
        });
        return { productId: product.ProductId, specId: spec.ProductSpecsId, faqId: faq.FAQsId };
      });
      try {
        cookieContext.accessToken = "";
        if (role !== "anonymous") {
          const response = await login(
            new Request("http://localhost/api/auth/login", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ username: usernames[role], password }),
            })
          );
          cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
        }
        const params = { id: String(fixture.productId) };
        const specs = () =>
          updateProductSpecs(
            new NextRequest("http://localhost/api/specs/update", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                productId: fixture.productId,
                specs: [
                  { ProductSpecsId: fixture.specId, Title: "changed", Description: "changed" },
                ],
              }),
            })
          );
        const faqs = () =>
          updateProductFaqs(
            new Request("http://localhost/", {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify([{ question: "changed", answer: "changed" }]),
            }),
            { params: Promise.resolve(params) }
          );
        const specResponse = await specs();
        const faqResponse = await faqs();
        expect
          .soft([specResponse.status, faqResponse.status])
          .toEqual(role === "anonymous" ? [401, 401] : [403, 403]);
        expect
          .soft(
            (await db.productSpecs.findUnique({ where: { ProductSpecsId: fixture.specId } }))?.Title
          )
          .toBe("original spec");
        expect
          .soft((await db.fAQs.findUnique({ where: { FAQsId: fixture.faqId } }))?.Title)
          .toBe("original faq");
        const publicRead = await readProductFaqs(new Request("http://localhost/"), {
          params: Promise.resolve(params),
        });
        expect(publicRead.status).toBe(200);
        const admin = await login(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: usernames.Admin, password }),
          })
        );
        cookieContext.accessToken = (admin as NextResponse).cookies.get("accessToken")!.value;
        expect((await specs()).status).toBe(200);
        expect((await faqs()).status).toBe(200);
        expect(
          (await db.productSpecs.findUnique({ where: { ProductSpecsId: fixture.specId } }))?.Title
        ).toBe("changed");
        expect(
          (await db.fAQs.findMany({ where: { ProductId: fixture.productId } }))[0]?.Title
        ).toBe("changed");
      } finally {
        const specs = await db.productSpecs.findMany({
          where: { ProductId: fixture.productId },
          select: { ProductSpecsId: true },
        });
        const faqs = await db.fAQs.findMany({
          where: { ProductId: fixture.productId },
          select: { FAQsId: true },
        });
        await db.productSpecs.deleteMany({
          where: { ProductSpecsId: { in: specs.map((item) => item.ProductSpecsId) } },
        });
        await db.fAQs.deleteMany({ where: { FAQsId: { in: faqs.map((item) => item.FAQsId) } } });
        await db.product.deleteMany({ where: { ProductId: fixture.productId } });
        expect(await db.product.count({ where: { ProductId: fixture.productId } })).toBe(0);
        cookieContext.accessToken = "";
      }
    }
  );

  it.each(["anonymous", "Public", "Branch"] as const)(
    "denies %s overview detail association and deletion",
    async (role) => {
      const fixture = await db.$transaction(async (tx) => {
        const product = await tx.product.create({ data: { Name: `qa_detail_${role}_${suffix}` } });
        const master = await tx.master_ProductOverviewDetails.create({
          data: { Title: "owned test detail", Description: "test", Img: "" },
        });
        await tx.master_ProductOverviewDetails.update({
          where: { id: master.id },
          data: { ProductOverviewDetailsId: master.id },
        });
        return { productId: product.ProductId, detailId: master.id };
      });
      try {
        cookieContext.accessToken = "";
        if (role !== "anonymous") {
          const response = await login(
            new Request("http://localhost/api/auth/login", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ username: usernames[role], password }),
            })
          );
          cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
        }
        const add = () =>
          addOverviewAssociation(
            new NextRequest("http://localhost/", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify([
                {
                  ProductOverviewDetailsId: fixture.detailId,
                  ProductId: fixture.productId,
                  ProductName: "test",
                },
              ]),
            })
          );
        const update = () =>
          updateOverviewAssociations(
            new Request("http://localhost/", {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                productId: fixture.productId,
                selectedDetails: [],
                ProductName: "test",
              }),
            })
          );
        const remove = () =>
          deleteOverviewDetail(new Request("http://localhost/", { method: "DELETE" }), {
            params: Promise.resolve({ id: String(fixture.detailId) }),
          });
        const expected = role === "anonymous" ? 401 : 403;
        expect((await add()).status).toBe(expected);
        expect((await update()).status).toBe(expected);
        expect((await remove()).status).toBe(expected);
        expect(
          await db.details_ProductOverviewDetails.count({ where: { productid: fixture.productId } })
        ).toBe(0);
        expect(
          await db.master_ProductOverviewDetails.findUnique({ where: { id: fixture.detailId } })
        ).not.toBeNull();
        const admin = await login(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: usernames.Admin, password }),
          })
        );
        cookieContext.accessToken = (admin as NextResponse).cookies.get("accessToken")!.value;
        expect((await add()).status).toBe(200);
        expect(
          await db.details_ProductOverviewDetails.count({ where: { productid: fixture.productId } })
        ).toBe(1);
        expect((await update()).status).toBe(200);
        expect(
          await db.details_ProductOverviewDetails.count({ where: { productid: fixture.productId } })
        ).toBe(0);
        expect((await remove()).status).toBe(200);
        expect(
          await db.master_ProductOverviewDetails.findUnique({ where: { id: fixture.detailId } })
        ).toBeNull();
      } finally {
        const associations = await db.details_ProductOverviewDetails.findMany({
          where: { productid: fixture.productId },
          select: { id: true },
        });
        await db.details_ProductOverviewDetails.deleteMany({
          where: { id: { in: associations.map((row) => row.id) } },
        });
        await db.master_ProductOverviewDetails.deleteMany({ where: { id: fixture.detailId } });
        await db.product.deleteMany({ where: { ProductId: fixture.productId } });
        cookieContext.accessToken = "";
      }
    }
  );

  it("keeps specifications scoped to their product and rolls back a failed save", async () => {
    const fixture = await db.$transaction(async (tx) => {
      const first = await tx.product.create({ data: { Name: `qa_spec_a_${suffix}` } });
      const second = await tx.product.create({ data: { Name: `qa_spec_b_${suffix}` } });
      const own = await tx.productSpecs.create({
        data: { ProductId: first.ProductId, Title: "own", Available: true },
      });
      const foreign = await tx.productSpecs.create({
        data: { ProductId: second.ProductId, Title: "foreign", Available: true },
      });
      return {
        first: first.ProductId,
        second: second.ProductId,
        own: own.ProductSpecsId,
        foreign: foreign.ProductSpecsId,
      };
    });
    try {
      const admin = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Admin, password }),
        })
      );
      cookieContext.accessToken = (admin as NextResponse).cookies.get("accessToken")!.value;
      const save = (specs: unknown) =>
        updateProductSpecs(
          new NextRequest("http://localhost/", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ productId: fixture.first, specs }),
          })
        );
      const response = await save([{ ProductSpecsId: fixture.foreign, Title: "tampered" }]);
      expect.soft(response.status).toBe(400);
      expect
        .soft(
          (await db.productSpecs.findUniqueOrThrow({ where: { ProductSpecsId: fixture.own } }))
            .Available
        )
        .toBe(true);
      expect
        .soft(
          (await db.productSpecs.findUniqueOrThrow({ where: { ProductSpecsId: fixture.foreign } }))
            .Title
        )
        .toBe("foreign");
      const invalid = await save([
        { ProductSpecsId: fixture.own, Title: "edited" },
        { Title: "x".repeat(10001) },
      ]);
      expect.soft(invalid.status).toBeGreaterThanOrEqual(400);
      const own = await db.productSpecs.findUniqueOrThrow({
        where: { ProductSpecsId: fixture.own },
      });
      expect.soft([own.Title, own.Available]).toEqual(["own", true]);
    } finally {
      await db.productSpecs.deleteMany({
        where: { ProductSpecsId: { in: [fixture.own, fixture.foreign] } },
      });
      await db.product.deleteMany({
        where: { ProductId: { in: [fixture.first, fixture.second] } },
      });
      cookieContext.accessToken = "";
    }
  });

  it("preserves FAQs on failed replacement and removes them when the last is deleted", async () => {
    const fixture = await db.$transaction(async (tx) => {
      const first = await tx.product.create({ data: { Name: `qa_faq_a_${suffix}` } });
      const second = await tx.product.create({ data: { Name: `qa_faq_b_${suffix}` } });
      const own = await tx.fAQs.create({
        data: {
          ProductId: first.ProductId,
          Title: "original",
          Description: "answer",
          Available: true,
        },
      });
      const other = await tx.fAQs.create({
        data: {
          ProductId: second.ProductId,
          Title: "other",
          Description: "answer",
          Available: true,
        },
      });
      return {
        first: first.ProductId,
        second: second.ProductId,
        own: own.FAQsId,
        other: other.FAQsId,
      };
    });
    let replacementId: number | undefined;
    try {
      const admin = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Admin, password }),
        })
      );
      cookieContext.accessToken = (admin as NextResponse).cookies.get("accessToken")!.value;
      const save = (faqs: unknown) =>
        updateProductFaqs(
          new Request("http://localhost/", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(faqs),
          }),
          { params: Promise.resolve({ id: String(fixture.first) }) }
        );
      expect.soft((await save([])).status).toBe(200);
      expect.soft(await db.fAQs.count({ where: { ProductId: fixture.first } })).toBe(0);
      await db.fAQs.deleteMany({ where: { FAQsId: fixture.own } });
      const replacement = await db.fAQs.create({
        data: {
          ProductId: fixture.first,
          Title: "original",
          Description: "answer",
          Available: true,
        },
      });
      replacementId = replacement.FAQsId;
      expect
        .soft((await save([{ question: "x".repeat(10001), answer: "answer" }])).status)
        .toBeGreaterThanOrEqual(400);
      expect
        .soft((await db.fAQs.findUnique({ where: { FAQsId: replacementId } }))?.Title)
        .toBe("original");
      expect
        .soft((await db.fAQs.findUnique({ where: { FAQsId: fixture.other } }))?.Title)
        .toBe("other");
    } finally {
      await db.fAQs.deleteMany({ where: { FAQsId: { in: [fixture.own, fixture.other] } } });
      if (replacementId) await db.fAQs.deleteMany({ where: { FAQsId: replacementId } });
      await db.product.deleteMany({
        where: { ProductId: { in: [fixture.first, fixture.second] } },
      });
      cookieContext.accessToken = "";
    }
  });

  it("rolls back overview detail association changes when a selected detail cannot be saved", async () => {
    const fixture = await db.$transaction(async (tx) => {
      const product = await tx.product.create({ data: { Name: `qa_detail_tx_${suffix}` } });
      const old = await tx.master_ProductOverviewDetails.create({
        data: { Title: "old", Description: "old", Img: "" },
      });
      const next = await tx.master_ProductOverviewDetails.create({
        data: { Title: "new", Description: "new", Img: "" },
      });
      await tx.master_ProductOverviewDetails.update({
        where: { id: old.id },
        data: { ProductOverviewDetailsId: old.id },
      });
      await tx.master_ProductOverviewDetails.update({
        where: { id: next.id },
        data: { ProductOverviewDetailsId: next.id },
      });
      const association = await tx.details_ProductOverviewDetails.create({
        data: {
          productid: product.ProductId,
          ProductOverviewDetailsId: old.id,
          ProductName: "test",
        },
      });
      return {
        productId: product.ProductId,
        oldId: old.id,
        nextId: next.id,
        associationId: association.id,
      };
    });
    try {
      const absentId = 2147483647;
      expect(
        await db.master_ProductOverviewDetails.findUnique({
          where: { ProductOverviewDetailsId: absentId },
        })
      ).toBeNull();
      const admin = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Admin, password }),
        })
      );
      cookieContext.accessToken = (admin as NextResponse).cookies.get("accessToken")!.value;
      const response = await updateOverviewAssociations(
        new Request("http://localhost/", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productId: fixture.productId,
            ProductName: "test",
            selectedDetails: [
              { ProductOverviewDetailsId: fixture.nextId },
              { ProductOverviewDetailsId: absentId },
            ],
          }),
        })
      );
      expect.soft(response.status).toBeGreaterThanOrEqual(400);
      const rows = await db.details_ProductOverviewDetails.findMany({
        where: { productid: fixture.productId },
        select: { ProductOverviewDetailsId: true },
      });
      expect.soft(rows.map((row) => row.ProductOverviewDetailsId)).toEqual([fixture.oldId]);
      const success = await updateOverviewAssociations(
        new Request("http://localhost/", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productId: fixture.productId,
            ProductName: "test",
            selectedDetails: [
              { ProductOverviewDetailsId: fixture.nextId },
              { ProductOverviewDetailsId: fixture.nextId },
            ],
          }),
        })
      );
      expect(success.status).toBe(200);
      const saved = await db.details_ProductOverviewDetails.findMany({
        where: { productid: fixture.productId },
        select: { ProductOverviewDetailsId: true },
      });
      expect(saved.map((row) => row.ProductOverviewDetailsId)).toEqual([fixture.nextId]);
    } finally {
      const rows = await db.details_ProductOverviewDetails.findMany({
        where: { productid: fixture.productId },
        select: { id: true },
      });
      await db.details_ProductOverviewDetails.deleteMany({
        where: { id: { in: rows.map((row) => row.id) } },
      });
      await db.master_ProductOverviewDetails.deleteMany({
        where: { id: { in: [fixture.oldId, fixture.nextId] } },
      });
      await db.product.deleteMany({ where: { ProductId: fixture.productId } });
      cookieContext.accessToken = "";
    }
  });

  it("stores customer proposal totals from their lines and rolls back a failed later line", async () => {
    const product = await db.product.create({ data: { Name: `qa_customer_invoice_${suffix}` } });
    const names = [`qa_customer_total_${suffix}`, `qa_customer_failed_${suffix}`];
    const sequenceName = `admin_e2e_customer_invoice_${suffix}`.toLowerCase();
    const functionName = `admin_e2e_customer_invoice_${suffix}`.toLowerCase();
    const triggerName = `admin_e2e_customer_invoice_${suffix}`.toLowerCase();

    try {
      const loginResponse = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Public, password }),
        })
      );
      cookieContext.accessToken = (loginResponse as NextResponse).cookies.get("accessToken")!.value;

      const submit = (fullname: string) =>
        createCustomerInvoice(
          new Request("http://localhost/api/invoice", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              Fullname: fullname,
              Phonenumber: "09120000000",
              TotalAmount: 2,
              Products: [{ ProductId: product.ProductId, Quantity: 2, Price: 50, Discount: 5 }],
            }),
          })
        );

      const success = await submit(names[0]);
      expect(success.status).toBe(201);
      const savedInvoice = await db.invoice.findFirst({
        where: { Fullname: names[0], UserId: fixtureIds[2].userId },
      });
      expect(savedInvoice?.TotalAmount).toBe(90);
      const savedDetails = await db.invoice_Details.findMany({
        where: { Invoiceid: savedInvoice?.Invoiceid },
        orderBy: { Invoice_Details: "asc" },
      });
      expect(savedDetails).toHaveLength(2);
      expect(
        savedDetails.map((detail) => [detail.quantity, detail.price, detail.total_price])
      ).toEqual([
        [1, 45, 45],
        [1, 45, 45],
      ]);

      await db.$executeRawUnsafe(`CREATE SEQUENCE public.${sequenceName} START WITH 1`);
      await db.$executeRawUnsafe(`
        CREATE FUNCTION public.${functionName}() RETURNS trigger LANGUAGE plpgsql AS $trigger$
        DECLARE inserted bigint;
        BEGIN
          IF NEW."UserId" = ${fixtureIds[2].userId} AND NEW."ProductId" = ${product.ProductId} THEN
            inserted := nextval('public.${sequenceName}');
            IF inserted = 2 THEN RAISE EXCEPTION 'isolated customer invoice detail failure'; END IF;
          END IF;
          RETURN NEW;
        END $trigger$
      `);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER ${triggerName} BEFORE INSERT ON info."Invoice_Details"
        FOR EACH ROW EXECUTE FUNCTION public.${functionName}()
      `);

      const failed = await submit(names[1]);
      expect(failed.status).toBe(500);
      expect(
        await db.invoice.count({ where: { Fullname: names[1], UserId: fixtureIds[2].userId } })
      ).toBe(0);
      expect(
        await db.invoice_Details.count({
          where: { UserId: fixtureIds[2].userId, ProductId: product.ProductId },
        })
      ).toBe(2);
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON info."Invoice_Details"`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${functionName}()`);
      await db.$executeRawUnsafe(`DROP SEQUENCE IF EXISTS public.${sequenceName}`);
      const invoices = await db.invoice.findMany({
        where: { Fullname: { in: names }, UserId: fixtureIds[2].userId },
        select: { Invoiceid: true },
      });
      const invoiceIds = invoices.map((invoice) => invoice.Invoiceid);
      await db.invoice_Details.deleteMany({ where: { Invoiceid: { in: invoiceIds } } });
      await db.invoice.deleteMany({ where: { Invoiceid: { in: invoiceIds } } });
      await db.product.delete({ where: { ProductId: product.ProductId } });
      cookieContext.accessToken = "";
    }
  });

  it("rolls back Admin invoice deletion when deleting the header fails without changing stock", async () => {
    const branch = await db.branch.create({
      data: { UserID: fixtureIds[1].userId, name: `qa_invoice_delete_atomic_${suffix}` },
    });
    const product = await db.product.create({
      data: { Name: `qa_invoice_delete_atomic_${suffix}` },
    });
    const stock = await db.branchproduct.create({
      data: { branchid: branch.branchid, ProductId: product.ProductId, quantity: 5 },
    });
    const invoice = await db.invoice.create({
      data: {
        UserId: fixtureIds[1].userId,
        Fullname: `qa_invoice_delete_atomic_${suffix}`,
        TotalAmount: 100,
        Checked: false,
      },
    });
    const detail = await db.invoice_Details.create({
      data: {
        Invoiceid: invoice.Invoiceid,
        UserId: fixtureIds[1].userId,
        ProductId: product.ProductId,
        quantity: 1,
        price: 100,
        total_price: 100,
      },
    });
    const triggerName = `qa_invoice_delete_${suffix}`;
    const functionName = `qa_invoice_delete_${suffix}`;

    try {
      await db.$executeRawUnsafe(`
        CREATE FUNCTION public.${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF OLD."Invoiceid" = ${invoice.Invoiceid} THEN
            RAISE EXCEPTION 'isolated invoice header delete failure';
          END IF;
          RETURN OLD;
        END;
        $$
      `);
      await db.$executeRawUnsafe(`
        CREATE TRIGGER ${triggerName} BEFORE DELETE ON info."Invoice"
        FOR EACH ROW EXECUTE FUNCTION public.${functionName}()
      `);

      const adminLogin = (await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Admin, password }),
        })
      )) as NextResponse;
      expect(adminLogin.status).toBe(200);
      cookieContext.accessToken = adminLogin.cookies.get("accessToken")!.value;

      const response = await deleteInvoice(
        new Request(`http://localhost/api/admin/invoices?invoiceId=${invoice.Invoiceid}`, {
          method: "DELETE",
        })
      );
      expect(response.status).toBe(500);
      expect(
        await db.invoice.findUnique({ where: { Invoiceid: invoice.Invoiceid } })
      ).toMatchObject({
        Invoiceid: invoice.Invoiceid,
        UserId: fixtureIds[1].userId,
        Fullname: `qa_invoice_delete_atomic_${suffix}`,
        TotalAmount: 100,
        Checked: false,
      });
      expect(
        await db.invoice_Details.findUnique({
          where: { Invoice_Details: detail.Invoice_Details },
        })
      ).toMatchObject({
        Invoice_Details: detail.Invoice_Details,
        Invoiceid: invoice.Invoiceid,
        ProductId: product.ProductId,
        quantity: 1,
        price: 100,
        total_price: 100,
      });
      expect(
        await db.branchproduct.findUnique({
          where: { branchproductid: stock.branchproductid },
          select: { quantity: true },
        })
      ).toEqual({ quantity: 5 });
    } finally {
      cookieContext.accessToken = "";
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON info."Invoice"`);
      await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${functionName}()`);
      await db.invoice_Details.deleteMany({ where: { Invoiceid: invoice.Invoiceid } });
      await db.invoice.deleteMany({ where: { Invoiceid: invoice.Invoiceid } });
      expect(await db.invoice.findUnique({ where: { Invoiceid: invoice.Invoiceid } })).toBeNull();
      expect(
        await db.invoice_Details.findUnique({
          where: { Invoice_Details: detail.Invoice_Details },
        })
      ).toBeNull();
      await db.branchproduct.deleteMany({ where: { branchproductid: stock.branchproductid } });
      await db.branch.deleteMany({ where: { branchid: branch.branchid } });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      expect(
        await db.branchproduct.findUnique({ where: { branchproductid: stock.branchproductid } })
      ).toBeNull();
      expect(await db.branch.findUnique({ where: { branchid: branch.branchid } })).toBeNull();
      expect(await db.product.findUnique({ where: { ProductId: product.ProductId } })).toBeNull();
    }
  });

  it("prevents a branch from selling another branch's stock", async () => {
    const fixture = await db.$transaction(async (tx) => {
      const own = await tx.branch.create({
        data: { UserID: fixtureIds[1].userId, name: `qa_invoice_own_${suffix}` },
      });
      const other = await tx.branch.create({
        data: { UserID: fixtureIds[0].userId, name: `qa_invoice_other_${suffix}` },
      });
      const product = await tx.product.create({ data: { Name: `qa_invoice_product_${suffix}` } });
      const ownStock = await tx.branchproduct.create({
        data: { branchid: own.branchid, ProductId: product.ProductId, quantity: 5 },
      });
      const otherStock = await tx.branchproduct.create({
        data: { branchid: other.branchid, ProductId: product.ProductId, quantity: 7 },
      });
      return {
        ownId: own.branchid,
        otherId: other.branchid,
        productId: product.ProductId,
        stockIds: [ownStock.branchproductid, otherStock.branchproductid],
      };
    });
    const names = [`qa_foreign_sale_${suffix}`, `qa_own_sale_${suffix}`];
    try {
      const loginResponse = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Branch, password }),
        })
      );
      cookieContext.accessToken = (loginResponse as NextResponse).cookies.get("accessToken")!.value;
      const sale = (branchId: number, fullname: string) =>
        new Request("http://localhost/api/admin/invoices", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            branchId,
            invoiceData: {
              Fullname: fullname,
              Phonenumber: "09120000000",
              TotalAmount: 10,
              Date: "2026-11-28",
              UserId: fixtureIds[1].userId,
              products: [{ ProductId: fixture.productId, quantity: 1, price: 10, total_price: 10 }],
            },
          }),
        });
      const foreign = await createInvoice(sale(fixture.otherId, names[0]));
      const foreignRows = await db.invoice.findMany({
        where: { Fullname: names[0], UserId: fixtureIds[1].userId },
      });
      const foreignStock = await db.branchproduct.findUnique({
        where: { branchproductid: fixture.stockIds[1] },
      });
      expect.soft(foreign.status).toBe(403);
      expect.soft(foreignRows).toHaveLength(0);
      expect.soft(foreignStock?.quantity).toBe(7);
      const own = await createInvoice(sale(fixture.ownId, names[1]));
      expect(own.status).toBe(201);
      expect(
        (await db.branchproduct.findUnique({ where: { branchproductid: fixture.stockIds[0] } }))
          ?.quantity
      ).toBe(4);
      expect(
        (await db.branchproduct.findUnique({ where: { branchproductid: fixture.stockIds[1] } }))
          ?.quantity
      ).toBe(7);
    } finally {
      const invoices = await db.invoice.findMany({
        where: { Fullname: { in: names }, UserId: fixtureIds[1].userId },
        select: { Invoiceid: true },
      });
      const ids = invoices.map((invoice) => invoice.Invoiceid);
      await db.invoice_Details.deleteMany({ where: { Invoiceid: { in: ids } } });
      await db.invoice.deleteMany({ where: { Invoiceid: { in: ids } } });
      await db.branchproduct.deleteMany({ where: { branchproductid: { in: fixture.stockIds } } });
      await db.branch.deleteMany({ where: { branchid: { in: [fixture.ownId, fixture.otherId] } } });
      await db.product.deleteMany({ where: { ProductId: fixture.productId } });
      expect(await db.invoice.count({ where: { Invoiceid: { in: ids } } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("allows only one concurrent sale of the last unit", async () => {
    const fixture = await db.$transaction(async (tx) => {
      const branch = await tx.branch.create({
        data: { UserID: fixtureIds[1].userId, name: `qa_race_branch_${suffix}` },
      });
      const product = await tx.product.create({ data: { Name: `qa_race_product_${suffix}` } });
      const stock = await tx.branchproduct.create({
        data: { branchid: branch.branchid, ProductId: product.ProductId, quantity: 1 },
      });
      return {
        branchId: branch.branchid,
        productId: product.ProductId,
        stockId: stock.branchproductid,
      };
    });
    const names = [`qa_race_a_${suffix}`, `qa_race_b_${suffix}`];
    try {
      const loginResponse = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Branch, password }),
        })
      );
      cookieContext.accessToken = (loginResponse as NextResponse).cookies.get("accessToken")!.value;
      const sale = (name: string) =>
        createInvoice(
          new Request("http://localhost/api/admin/invoices", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              branchId: fixture.branchId,
              invoiceData: {
                Fullname: name,
                Phonenumber: "09120000000",
                TotalAmount: 10,
                Date: "2026-11-28",
                UserId: fixtureIds[1].userId,
                products: [
                  { ProductId: fixture.productId, quantity: 1, price: 10, total_price: 10 },
                ],
              },
            }),
          })
        );
      const responses = await Promise.all(names.map(sale));
      const invoices = await db.invoice.findMany({
        where: { Fullname: { in: names }, UserId: fixtureIds[1].userId },
        include: { Invoice_Details: true },
      });
      const stock = await db.branchproduct.findUnique({
        where: { branchproductid: fixture.stockId },
      });
      expect.soft(responses.map((response) => response.status).sort()).toEqual([201, 409]);
      expect.soft(invoices).toHaveLength(1);
      expect.soft(invoices[0]?.Invoice_Details).toHaveLength(1);
      expect.soft(stock?.quantity).toBe(0);
    } finally {
      const invoices = await db.invoice.findMany({
        where: { Fullname: { in: names }, UserId: fixtureIds[1].userId },
        select: { Invoiceid: true },
      });
      const ids = invoices.map((invoice) => invoice.Invoiceid);
      await db.invoice_Details.deleteMany({ where: { Invoiceid: { in: ids } } });
      await db.invoice.deleteMany({ where: { Invoiceid: { in: ids } } });
      await db.branchproduct.deleteMany({ where: { branchproductid: fixture.stockId } });
      await db.branch.deleteMany({ where: { branchid: fixture.branchId } });
      await db.product.deleteMany({ where: { ProductId: fixture.productId } });
      expect(await db.invoice.count({ where: { Invoiceid: { in: ids } } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("rolls back earlier lines and stock when a later warranty code already exists", async () => {
    const code = `qa_duplicate_${suffix}`;
    const attemptedName = `qa_failed_sale_${suffix}`;
    const fixture = await db.$transaction(async (tx) => {
      const branch = await tx.branch.create({
        data: { UserID: fixtureIds[1].userId, name: `qa_atomic_${suffix}` },
      });
      const product = await tx.product.create({ data: { Name: `qa_atomic_product_${suffix}` } });
      const stock = await tx.branchproduct.create({
        data: { branchid: branch.branchid, ProductId: product.ProductId, quantity: 7 },
      });
      const seedInvoice = await tx.invoice.create({
        data: { UserId: fixtureIds[2].userId, Fullname: `qa_seed_${suffix}` },
      });
      const detail = await tx.invoice_Details.create({
        data: {
          Invoiceid: seedInvoice.Invoiceid,
          ProductId: product.ProductId,
          UserId: fixtureIds[2].userId,
          quantity: 1,
        },
      });
      const warranty = await tx.warranty.create({
        data: {
          userid: fixtureIds[2].userId,
          invoicedetailid: detail.Invoice_Details,
          branchid: branch.branchid,
          ProductId: product.ProductId,
          warrantycode: code,
        },
      });
      return {
        branchId: branch.branchid,
        productId: product.ProductId,
        stockId: stock.branchproductid,
        invoiceId: seedInvoice.Invoiceid,
        detailId: detail.Invoice_Details,
        warrantyId: warranty.warrantyid,
      };
    });
    try {
      const loginResponse = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames.Branch, password }),
        })
      );
      cookieContext.accessToken = (loginResponse as NextResponse).cookies.get("accessToken")!.value;
      const response = await createInvoice(
        new Request("http://localhost/api/admin/invoices", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            branchId: fixture.branchId,
            invoiceData: {
              Fullname: attemptedName,
              Phonenumber: "09120000000",
              TotalAmount: 20,
              Date: "2026-11-28",
              UserId: fixtureIds[2].userId,
              products: [
                { ProductId: fixture.productId, quantity: 1, price: 10, total_price: 10 },
                {
                  ProductId: fixture.productId,
                  quantity: 1,
                  price: 10,
                  total_price: 10,
                  warranty: {
                    hasWarranty: true,
                    warrantycode: code,
                    startdate: "2026-01-01",
                    expirydate: "2027-01-01",
                  },
                },
              ],
            },
          }),
        })
      );
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(
        await db.invoice.count({ where: { Fullname: attemptedName, UserId: fixtureIds[2].userId } })
      ).toBe(0);
      expect(
        (await db.branchproduct.findUnique({ where: { branchproductid: fixture.stockId } }))
          ?.quantity
      ).toBe(7);
    } finally {
      const failed = await db.invoice.findMany({
        where: { Fullname: attemptedName, UserId: fixtureIds[2].userId },
        select: { Invoiceid: true },
      });
      const invoiceIds = [fixture.invoiceId, ...failed.map((item) => item.Invoiceid)];
      await db.warranty.deleteMany({ where: { warrantyid: fixture.warrantyId } });
      await db.invoice_Details.deleteMany({ where: { Invoiceid: { in: invoiceIds } } });
      await db.invoice.deleteMany({ where: { Invoiceid: { in: invoiceIds } } });
      await db.branchproduct.deleteMany({ where: { branchproductid: fixture.stockId } });
      await db.branch.deleteMany({ where: { branchid: fixture.branchId } });
      await db.product.deleteMany({ where: { ProductId: fixture.productId } });
      expect(await db.invoice.count({ where: { Invoiceid: { in: invoiceIds } } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it.each(["Public", "Branch"] as const)(
    "denies %s access to another branch inventory",
    async (role) => {
      const fixture = await db.$transaction(async (tx) => {
        const own = await tx.branch.create({
          data: { UserID: fixtureIds[1].userId, name: `qa_own_${role}_${suffix}` },
        });
        const other = await tx.branch.create({
          data: { UserID: fixtureIds[0].userId, name: `qa_other_${role}_${suffix}` },
        });
        const product = await tx.product.create({
          data: { Name: `qa_branch_product_${role}_${suffix}` },
        });
        const ownStock = await tx.branchproduct.create({
          data: { branchid: own.branchid, ProductId: product.ProductId, quantity: 5 },
        });
        const otherStock = await tx.branchproduct.create({
          data: { branchid: other.branchid, ProductId: product.ProductId, quantity: 7 },
        });
        const invoice = await tx.invoice.create({
          data: { UserId: fixtureIds[0].userId, Fullname: `qa_private_${suffix}`, TotalAmount: 35 },
        });
        const ownInvoice = await tx.invoice.create({
          data: {
            UserId: fixtureIds[1].userId,
            Fullname: `qa_own_invoice_${suffix}`,
            TotalAmount: 10,
          },
        });
        await tx.invoice_Details.create({
          data: { Invoiceid: invoice.Invoiceid, ProductId: product.ProductId, quantity: 1 },
        });
        await tx.invoice_Details.create({
          data: { Invoiceid: ownInvoice.Invoiceid, ProductId: product.ProductId, quantity: 1 },
        });
        return {
          ownId: own.branchid,
          otherId: other.branchid,
          productId: product.ProductId,
          ownStockId: ownStock.branchproductid,
          otherStockId: otherStock.branchproductid,
          invoiceId: invoice.Invoiceid,
          ownInvoiceId: ownInvoice.Invoiceid,
        };
      });
      try {
        cookieContext.accessToken = "";
        const anonymousInvoice = await invoiceDetail(new Request("http://localhost/"), {
          params: Promise.resolve({ invoiceId: String(fixture.invoiceId) }),
        });
        expect(anonymousInvoice.status).toBe(401);
        const loginResponse = await login(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: usernames[role], password }),
          })
        );
        cookieContext.accessToken = (loginResponse as NextResponse).cookies.get(
          "accessToken"
        )!.value;
        const params = { branchId: String(fixture.otherId), productId: String(fixture.productId) };
        const read = await listBranchProducts(new Request("http://localhost/"), {
          params: Promise.resolve(params),
        });
        const detail = await branchDetail(new Request("http://localhost/"), {
          params: Promise.resolve(params),
        });
        const invoices = await branchInvoices(new Request("http://localhost/"), {
          params: Promise.resolve(params),
        });
        const foreignInvoice = await invoiceDetail(new Request("http://localhost/"), {
          params: Promise.resolve({ invoiceId: String(fixture.invoiceId) }),
        });
        expect.soft(foreignInvoice.status).toBe(403);
        expect
          .soft(JSON.stringify(await foreignInvoice.json()))
          .not.toContain(`qa_private_${suffix}`);
        const aggregateList = await branchList(new Request("http://localhost/api/admin/branches"));
        const aggregateQuantity = await branchQuantity(new Request("http://localhost/"), {
          params: Promise.resolve({ productId: String(fixture.productId) }),
        });
        expect.soft([detail.status, invoices.status]).toEqual([403, 403]);
        expect.soft(JSON.stringify(await invoices.json())).not.toContain(`qa_private_${suffix}`);
        expect.soft([aggregateList.status, aggregateQuantity.status]).toEqual([403, 403]);
        const update = await updateBranchProduct(
          new Request("http://localhost/", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ quantity: 11 }),
          }),
          { params: Promise.resolve(params) }
        );
        const add = await addBranchProduct(
          new Request("http://localhost/", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ productId: fixture.productId, quantity: 2 }),
          }),
          { params: Promise.resolve(params) }
        );
        const afterWrites = await db.branchproduct.findUnique({
          where: { branchproductid: fixture.otherStockId },
        });
        const remove = await deleteBranchProduct(
          new Request("http://localhost/", { method: "DELETE" }),
          { params: Promise.resolve(params) }
        );
        const afterDelete = await db.branchproduct.findUnique({
          where: { branchproductid: fixture.otherStockId },
        });
        expect
          .soft([read.status, update.status, add.status, remove.status])
          .toEqual([403, 403, 403, 403]);
        expect.soft(afterWrites?.quantity).toBe(7);
        expect.soft(afterDelete?.quantity).toBe(7);
        const branchLogin = await login(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: usernames.Branch, password }),
          })
        );
        cookieContext.accessToken = (branchLogin as NextResponse).cookies.get("accessToken")!.value;
        const ownParams = { branchId: String(fixture.ownId), productId: String(fixture.productId) };
        const foreignInvoiceProduct = await checkBranchInvoiceProduct(
          new Request(
            `http://localhost/api/admin/branches/check-product?branchId=${fixture.ownId}&productId=${fixture.productId}&invoiceId=${fixture.invoiceId}`
          )
        );
        expect(foreignInvoiceProduct.status).toBe(403);
        const ownInvoiceProduct = await checkBranchInvoiceProduct(
          new Request(
            `http://localhost/api/admin/branches/check-product?branchId=${fixture.ownId}&productId=${fixture.productId}&invoiceId=${fixture.ownInvoiceId}`
          )
        );
        expect(ownInvoiceProduct.status).toBe(200);
        await expect(ownInvoiceProduct.json()).resolves.toEqual({ hasProduct: true });
        const ownRead = await listBranchProducts(new Request("http://localhost/"), {
          params: Promise.resolve(ownParams),
        });
        const ownWrite = await updateBranchProduct(
          new Request("http://localhost/", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ quantity: 6 }),
          }),
          { params: Promise.resolve(ownParams) }
        );
        expect(ownRead.status).toBe(200);
        expect(ownWrite.status).toBe(200);
        const ownInvoice = await invoiceDetail(new Request("http://localhost/"), {
          params: Promise.resolve({ invoiceId: String(fixture.ownInvoiceId) }),
        });
        expect(ownInvoice.status).toBe(200);
        expect((await ownInvoice.json()).Invoiceid).toBe(fixture.ownInvoiceId);
        expect(
          (
            await branchDetail(new Request("http://localhost/"), {
              params: Promise.resolve(ownParams),
            })
          ).status
        ).toBe(200);
        expect(
          (
            await branchInvoices(new Request("http://localhost/"), {
              params: Promise.resolve(ownParams),
            })
          ).status
        ).toBe(200);
        expect(
          (await db.branchproduct.findUnique({ where: { branchproductid: fixture.ownStockId } }))
            ?.quantity
        ).toBe(6);
        const adminLogin = await login(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: usernames.Admin, password }),
          })
        );
        cookieContext.accessToken = (adminLogin as NextResponse).cookies.get("accessToken")!.value;
        const adminRead = await listBranchProducts(new Request("http://localhost/"), {
          params: Promise.resolve(params),
        });
        expect(adminRead.status).toBe(200);
        const adminInvoice = await invoiceDetail(new Request("http://localhost/"), {
          params: Promise.resolve({ invoiceId: String(fixture.invoiceId) }),
        });
        expect(adminInvoice.status).toBe(200);
        expect((await adminInvoice.json()).Invoiceid).toBe(fixture.invoiceId);
        const adminInvoices = await branchInvoices(new Request("http://localhost/"), {
          params: Promise.resolve(params),
        });
        const adminQuantity = await branchQuantity(new Request("http://localhost/"), {
          params: Promise.resolve({ productId: String(fixture.productId) }),
        });
        const adminBranches = await branchList(
          new Request(`http://localhost/api/admin/branches?productId=${fixture.productId}`)
        );
        expect(adminInvoices.status).toBe(200);
        expect(adminQuantity.status).toBe(200);
        expect((await adminQuantity.json()).totalQuantity).toBe(13);
        expect(adminBranches.status).toBe(200);
        expect((await adminBranches.json()).data).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ branchid: fixture.ownId }),
            expect.objectContaining({ branchid: fixture.otherId }),
          ])
        );
        expect(await adminInvoices.json()).toEqual(
          expect.arrayContaining([expect.objectContaining({ Invoiceid: fixture.invoiceId })])
        );
      } finally {
        await db.invoice_Details.deleteMany({
          where: { Invoiceid: { in: [fixture.invoiceId, fixture.ownInvoiceId] } },
        });
        await db.invoice.deleteMany({
          where: { Invoiceid: { in: [fixture.invoiceId, fixture.ownInvoiceId] } },
        });
        expect(
          await db.invoice.count({
            where: { Invoiceid: { in: [fixture.invoiceId, fixture.ownInvoiceId] } },
          })
        ).toBe(0);
        await db.branchproduct.deleteMany({
          where: { branchproductid: { in: [fixture.ownStockId, fixture.otherStockId] } },
        });
        await db.branch.deleteMany({
          where: { branchid: { in: [fixture.ownId, fixture.otherId] } },
        });
        await db.product.deleteMany({ where: { ProductId: fixture.productId } });
        expect(
          await db.branchproduct.count({
            where: { branchproductid: { in: [fixture.ownStockId, fixture.otherStockId] } },
          })
        ).toBe(0);
        expect(
          await db.branch.count({ where: { branchid: { in: [fixture.ownId, fixture.otherId] } } })
        ).toBe(0);
        expect(await db.product.count({ where: { ProductId: fixture.productId } })).toBe(0);
        cookieContext.accessToken = "";
      }
    }
  );

  it.each(["Public", "Branch"] as const)(
    "denies %s warehouse stock reads and writes",
    async (role) => {
      const fixture = await db.$transaction(async (tx) => {
        const warehouse = await tx.warehouse.create({ data: { name: `qa_wh_${role}_${suffix}` } });
        const product = await tx.product.create({ data: { Name: `qa_product_${role}_${suffix}` } });
        const item = await tx.warehouseproduct.create({
          data: { warehouseid: warehouse.warehouseid, ProductId: product.ProductId, quantity: 7 },
        });
        return {
          warehouseId: warehouse.warehouseid,
          productId: product.ProductId,
          itemId: item.warehouseproductid,
        };
      });
      let unexpectedlyCreatedWarehouseId: number | undefined;
      try {
        const response = await login(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: usernames[role], password }),
          })
        );
        cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
        const params = {
          warehouseId: String(fixture.warehouseId),
          productId: String(fixture.itemId),
        };
        const read = await listWarehouseProducts(new Request("http://localhost/"), {
          params: Promise.resolve(params),
        });
        const write = await updateWarehouseProduct(
          new Request("http://localhost/", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ quantity: 11 }),
          }),
          { params: Promise.resolve(params) }
        );
        const list = await warehouseList(new Request("http://localhost/api/admin/warehouses"));
        const warehouse = await warehouseGet(new Request("http://localhost/"), {
          params: Promise.resolve(params),
        });
        const quantity = await warehouseQuantity(new Request("http://localhost/"), {
          params: Promise.resolve({ productId: String(fixture.productId) }),
        });
        const createWarehouse = await warehouseCreate(
          new Request("http://localhost/", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: `qa_denied_${role}_${suffix}` }),
          })
        );
        if (createWarehouse.status === 201)
          unexpectedlyCreatedWarehouseId = (await createWarehouse.json()).warehouseid;
        const updateWarehouse = await warehouseUpdate(
          new Request("http://localhost/", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ location: "test" }),
          }),
          { params: Promise.resolve(params) }
        );
        const addProduct = await addWarehouseProduct(
          new Request("http://localhost/", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              productId: fixture.productId,
              quantity: 2,
              ProductGradeId: null,
            }),
          }),
          { params: Promise.resolve(params) }
        );
        const removeItem = await deleteWarehouseProduct(
          new Request("http://localhost/", { method: "DELETE" }),
          { params: Promise.resolve(params) }
        );
        const removeWarehouse = await warehouseDelete(
          new Request("http://localhost/", { method: "DELETE" }),
          { params: Promise.resolve(params) }
        );
        const persisted = await db.warehouseproduct.findUnique({
          where: { warehouseproductid: fixture.itemId },
        });
        expect.soft(read.status).toBe(403);
        expect.soft(write.status).toBe(403);
        expect
          .soft([
            list.status,
            warehouse.status,
            quantity.status,
            removeItem.status,
            removeWarehouse.status,
          ])
          .toEqual([403, 403, 403, 403, 403]);
        expect
          .soft([createWarehouse.status, updateWarehouse.status, addProduct.status])
          .toEqual([403, 403, 403]);
        expect.soft(persisted?.quantity).toBe(7);
        const adminLogin = await login(
          new Request("http://localhost/api/auth/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: usernames.Admin, password }),
          })
        );
        cookieContext.accessToken = (adminLogin as NextResponse).cookies.get("accessToken")!.value;
        const adminRead = await listWarehouseProducts(new Request("http://localhost/"), {
          params: Promise.resolve(params),
        });
        const adminWrite = await updateWarehouseProduct(
          new Request("http://localhost/", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ quantity: 9 }),
          }),
          { params: Promise.resolve(params) }
        );
        expect(adminRead.status).toBe(200);
        expect(adminWrite.status).toBe(200);
        expect(
          (await db.warehouseproduct.findUnique({ where: { warehouseproductid: fixture.itemId } }))
            ?.quantity
        ).toBe(9);
      } finally {
        if (unexpectedlyCreatedWarehouseId)
          await db.warehouse.deleteMany({ where: { warehouseid: unexpectedlyCreatedWarehouseId } });
        await db.warehouseproduct.deleteMany({ where: { warehouseproductid: fixture.itemId } });
        await db.warehouse.deleteMany({ where: { warehouseid: fixture.warehouseId } });
        await db.product.deleteMany({ where: { ProductId: fixture.productId } });
        expect(
          await db.warehouseproduct.count({ where: { warehouseproductid: fixture.itemId } })
        ).toBe(0);
        expect(await db.warehouse.count({ where: { warehouseid: fixture.warehouseId } })).toBe(0);
        expect(await db.product.count({ where: { ProductId: fixture.productId } })).toBe(0);
        cookieContext.accessToken = "";
      }
    }
  );

  it("blocks Admin warehouse deletion while stock remains and preserves sibling stock", async () => {
    const adminLogin = await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: usernames.Admin, password }),
      })
    );
    cookieContext.accessToken = (adminLogin as NextResponse).cookies.get("accessToken")!.value;

    const fixture = await db.$transaction(async (tx) => {
      const product = await tx.product.create({ data: { Name: `qa_warehouse_delete_${suffix}` } });
      const [targetWarehouse, siblingWarehouse] = await Promise.all([
        tx.warehouse.create({ data: { name: `qa_delete_target_${suffix}` } }),
        tx.warehouse.create({ data: { name: `qa_delete_sibling_${suffix}` } }),
      ]);
      const [targetStock, siblingStock] = await Promise.all([
        tx.warehouseproduct.create({
          data: {
            warehouseid: targetWarehouse.warehouseid,
            ProductId: product.ProductId,
            quantity: 5,
          },
        }),
        tx.warehouseproduct.create({
          data: {
            warehouseid: siblingWarehouse.warehouseid,
            ProductId: product.ProductId,
            quantity: 7,
          },
        }),
      ]);
      return {
        productId: product.ProductId,
        targetWarehouseId: targetWarehouse.warehouseid,
        siblingWarehouseId: siblingWarehouse.warehouseid,
        targetStockId: targetStock.warehouseproductid,
        siblingStockId: siblingStock.warehouseproductid,
      };
    });

    try {
      const response = await warehouseDelete(
        new Request("http://localhost/", { method: "DELETE" }),
        {
          params: Promise.resolve({ warehouseId: String(fixture.targetWarehouseId) }),
        }
      );
      const body = await response.json();
      const [targetWarehouse, targetStock, siblingStock, inventoryRows] = await Promise.all([
        db.warehouse.findUnique({ where: { warehouseid: fixture.targetWarehouseId } }),
        db.warehouseproduct.findUnique({ where: { warehouseproductid: fixture.targetStockId } }),
        db.warehouseproduct.findUnique({ where: { warehouseproductid: fixture.siblingStockId } }),
        db.warehouseproduct.findMany({ where: { ProductId: fixture.productId } }),
      ]);

      expect(response.status).toBe(409);
      expect(body).toMatchObject({
        code: "WAREHOUSE_HAS_STOCK",
        productCount: 1,
        totalQuantity: 5,
      });
      expect(body.error).toContain("موجودی دارد قابل حذف نیست");
      expect(targetWarehouse?.warehouseid).toBe(fixture.targetWarehouseId);
      expect(targetStock).toMatchObject({
        warehouseproductid: fixture.targetStockId,
        warehouseid: fixture.targetWarehouseId,
        ProductId: fixture.productId,
        quantity: 5,
      });
      expect(siblingStock).toMatchObject({
        warehouseproductid: fixture.siblingStockId,
        warehouseid: fixture.siblingWarehouseId,
        ProductId: fixture.productId,
        quantity: 7,
      });
      expect(inventoryRows.reduce((total, row) => total + (row.quantity ?? 0), 0)).toBe(12);

      await db.warehouseproduct.update({
        where: { warehouseproductid: fixture.targetStockId },
        data: { quantity: 0 },
      });
      const zeroQuantityResponse = await warehouseDelete(
        new Request("http://localhost/", { method: "DELETE" }),
        {
          params: Promise.resolve({ warehouseId: String(fixture.targetWarehouseId) }),
        }
      );
      const zeroQuantityBody = await zeroQuantityResponse.json();
      const [warehouseAfterZeroDelete, targetStockAfterZeroDelete, siblingStockAfterZeroDelete] =
        await Promise.all([
          db.warehouse.findUnique({ where: { warehouseid: fixture.targetWarehouseId } }),
          db.warehouseproduct.findUnique({
            where: { warehouseproductid: fixture.targetStockId },
          }),
          db.warehouseproduct.findUnique({
            where: { warehouseproductid: fixture.siblingStockId },
          }),
        ]);

      expect(zeroQuantityResponse.status).toBe(409);
      expect(zeroQuantityBody).toMatchObject({
        code: "WAREHOUSE_HAS_STOCK",
        productCount: 1,
        totalQuantity: 0,
      });
      expect(warehouseAfterZeroDelete?.warehouseid).toBe(fixture.targetWarehouseId);
      expect(targetStockAfterZeroDelete).toMatchObject({
        warehouseproductid: fixture.targetStockId,
        warehouseid: fixture.targetWarehouseId,
        ProductId: fixture.productId,
        quantity: 0,
      });
      expect(siblingStockAfterZeroDelete).toMatchObject({
        warehouseproductid: fixture.siblingStockId,
        warehouseid: fixture.siblingWarehouseId,
        ProductId: fixture.productId,
        quantity: 7,
      });
    } finally {
      await db.warehouseproduct.deleteMany({
        where: { warehouseproductid: { in: [fixture.targetStockId, fixture.siblingStockId] } },
      });
      await db.warehouse.deleteMany({
        where: {
          warehouseid: { in: [fixture.targetWarehouseId, fixture.siblingWarehouseId] },
        },
      });
      await db.product.deleteMany({ where: { ProductId: fixture.productId } });
      expect(
        await db.warehouseproduct.count({
          where: { warehouseproductid: { in: [fixture.targetStockId, fixture.siblingStockId] } },
        })
      ).toBe(0);
      expect(
        await db.warehouse.count({
          where: { warehouseid: { in: [fixture.targetWarehouseId, fixture.siblingWarehouseId] } },
        })
      ).toBe(0);
      expect(await db.product.count({ where: { ProductId: fixture.productId } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("denies non-admin grade and QR writes while Admin changes exact persisted fields", async () => {
    const product = await db.product.create({
      data: {
        Name: `qa_admin_configuration_${suffix}`,
        QrCode_Key: "qa-original-key",
        QrCode_expiryDays: "30",
      },
    });
    let gradeId: number | undefined;

    const loginAs = async (role: "Admin" | "Branch" | "Public") => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
    };

    try {
      cookieContext.accessToken = "";
      const anonymousGradeCreate = await createProductGrade(
        new Request("http://localhost/api/products/grades", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productId: product.ProductId,
            grade: "A",
            price: 100000.25,
            discount: 250.75,
          }),
        }) as NextRequest
      );
      const anonymousQrUpdate = await updateProductQrCode(
        new Request("http://localhost/api/products/qrCode", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productId: product.ProductId,
            qrCodeKey: "qa-anonymous",
            qrCodeExpiryDays: 10,
          }),
        }) as NextRequest
      );
      const anonymousQrDelete = await deleteProductQrCode(
        new Request("http://localhost/api/products/qrCode", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ productId: product.ProductId }),
        }) as NextRequest
      );
      expect(anonymousGradeCreate.status).toBe(401);
      expect(anonymousQrUpdate.status).toBe(401);
      expect(anonymousQrDelete.status).toBe(401);

      for (const role of ["Branch", "Public"] as const) {
        await loginAs(role);
        const gradeCreate = await createProductGrade(
          new Request("http://localhost/api/products/grades", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ productId: product.ProductId, grade: "A", price: 100000 }),
          }) as NextRequest
        );
        const qrUpdate = await updateProductQrCode(
          new Request("http://localhost/api/products/qrCode", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              productId: product.ProductId,
              qrCodeKey: `qa-${role}`,
              qrCodeExpiryDays: 10,
            }),
          }) as NextRequest
        );
        const qrDelete = await deleteProductQrCode(
          new Request("http://localhost/api/products/qrCode", {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ productId: product.ProductId }),
          }) as NextRequest
        );

        expect(gradeCreate.status).toBe(403);
        expect(qrUpdate.status).toBe(403);
        expect(qrDelete.status).toBe(403);
        expect(await db.productGrade.count({ where: { ProductId: product.ProductId } })).toBe(0);
        expect(
          await db.product.findUniqueOrThrow({
            where: { ProductId: product.ProductId },
            select: { QrCode_Key: true, QrCode_expiryDays: true },
          })
        ).toEqual({ QrCode_Key: "qa-original-key", QrCode_expiryDays: "30" });
      }

      await loginAs("Admin");
      const createdGrade = await createProductGrade(
        new Request("http://localhost/api/products/grades", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productId: product.ProductId,
            grade: "A",
            price: 100000.25,
            discount: 250.75,
          }),
        }) as NextRequest
      );
      expect(createdGrade.status).toBe(201);
      gradeId = (await createdGrade.json()).ProductGradeId;
      expect(await db.productGrade.count({ where: { ProductId: product.ProductId } })).toBe(1);

      for (const role of ["Anonymous", "Branch", "Public"] as const) {
        if (role === "Anonymous") cookieContext.accessToken = "";
        else await loginAs(role);
        const params = { params: Promise.resolve({ productId: String(gradeId) }) };
        const gradeUpdate = await updateProductGrade(
          new Request("http://localhost/api/products/grades/1", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ grade: "B", price: 200000 }),
          }) as NextRequest,
          params
        );
        const gradeDelete = await deleteProductGrade(
          new Request("http://localhost/api/products/grades/1", {
            method: "DELETE",
          }) as NextRequest,
          params
        );
        const deniedStatus = role === "Anonymous" ? 401 : 403;
        expect(gradeUpdate.status).toBe(deniedStatus);
        expect(gradeDelete.status).toBe(deniedStatus);
        expect(
          await db.productGrade.findUniqueOrThrow({ where: { ProductGradeId: gradeId } })
        ).toMatchObject({
          Grade: "A",
          Price: 100000.25,
          discount: 250.75,
        });
      }

      await loginAs("Admin");
      const adminGradeUpdate = await updateProductGrade(
        new Request("http://localhost/api/products/grades/1", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ grade: "B", price: 200000.75, discount: 1250.5 }),
        }) as NextRequest,
        { params: Promise.resolve({ productId: String(gradeId) }) }
      );
      expect(adminGradeUpdate.status).toBe(200);
      expect(
        await db.productGrade.findUniqueOrThrow({ where: { ProductGradeId: gradeId } })
      ).toMatchObject({
        Grade: "B",
        Price: 200000.75,
        discount: 1250.5,
      });
      const adminGradeDelete = await deleteProductGrade(
        new Request("http://localhost/api/products/grades/1", { method: "DELETE" }) as NextRequest,
        { params: Promise.resolve({ productId: String(gradeId) }) }
      );
      expect(adminGradeDelete.status).toBe(200);
      expect(await db.productGrade.count({ where: { ProductId: product.ProductId } })).toBe(0);
      gradeId = undefined;

      const adminQrUpdate = await updateProductQrCode(
        new Request("http://localhost/api/products/qrCode", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productId: product.ProductId,
            qrCodeKey: "qa-admin-key",
            qrCodeExpiryDays: 45,
          }),
        }) as NextRequest
      );
      expect(adminQrUpdate.status).toBe(200);
      expect(
        await db.product.findUniqueOrThrow({
          where: { ProductId: product.ProductId },
          select: { QrCode_Key: true, QrCode_expiryDays: true },
        })
      ).toEqual({ QrCode_Key: "qa-admin-key", QrCode_expiryDays: "45" });
      const adminQrDelete = await deleteProductQrCode(
        new Request("http://localhost/api/products/qrCode", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ productId: product.ProductId }),
        }) as NextRequest
      );
      expect(adminQrDelete.status).toBe(200);
      expect(
        await db.product.findUniqueOrThrow({
          where: { ProductId: product.ProductId },
          select: { QrCode_Key: true, QrCode_expiryDays: true },
        })
      ).toEqual({ QrCode_Key: null, QrCode_expiryDays: null });
    } finally {
      if (gradeId) await db.productGrade.deleteMany({ where: { ProductGradeId: gradeId } });
      await db.product.delete({ where: { ProductId: product.ProductId } });
      expect(await db.product.count({ where: { ProductId: product.ProductId } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("denies Public and Branch access to admin FAQ, page metadata and product-limit APIs", async () => {
    const question = `qa_admin_faq_${suffix}`;
    const attemptedQuestion = `qa_admin_faq_attempt_${suffix}`;
    const faq = await db.faqDetails.create({
      data: { Q: question, A: "test-owned answer", Available: true },
    });
    const product = await db.product.create({
      data: {
        Name: `qa_admin_limits_${suffix}`,
        Minimum_Amount: 2,
        Maximum_Amount: 9,
      },
    });
    const ownedFaqIds = [faq.FaqDetailsid];

    const loginAs = async (role: "Admin" | "Branch" | "Public") => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
    };

    const faqParams = { params: Promise.resolve({ id: String(faq.FaqDetailsid) }) };
    const productParams = { params: Promise.resolve({ productId: String(product.ProductId) }) };
    const makeRequest = (method: string, body?: unknown) =>
      new NextRequest("http://localhost/", {
        method,
        ...(body === undefined
          ? {}
          : {
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }),
      });

    try {
      for (const role of ["Branch", "Public"] as const) {
        await loginAs(role);
        const responses = await Promise.all([
          listAdminFaqs(),
          createAdminFaq(makeRequest("POST", { Q: attemptedQuestion, A: "attempted" })),
          readAdminFaq(makeRequest("GET"), faqParams),
          updateAdminFaq(makeRequest("PUT", { Q: "tampered" }), faqParams),
          deleteAdminFaq(makeRequest("DELETE"), faqParams),
          readAdminPageManager(),
          updateProductAmountLimits(
            makeRequest("PATCH", { minimum_amount: 4, maximum_amount: 12 }),
            productParams
          ),
        ]);
        expect(responses.map((response) => response.status)).toEqual(Array(7).fill(403));
        expect(
          await db.faqDetails.findUniqueOrThrow({ where: { FaqDetailsid: faq.FaqDetailsid } })
        ).toMatchObject({ Q: question, A: "test-owned answer", Available: true });
        expect(await db.product.count({ where: { ProductId: product.ProductId } })).toBe(1);
        expect(
          await db.product.findUniqueOrThrow({
            where: { ProductId: product.ProductId },
            select: { Minimum_Amount: true, Maximum_Amount: true },
          })
        ).toEqual({ Minimum_Amount: 2, Maximum_Amount: 9 });

        const attemptedFaq = await db.faqDetails.findFirst({ where: { Q: attemptedQuestion } });
        if (attemptedFaq) ownedFaqIds.push(attemptedFaq.FaqDetailsid);
      }

      await loginAs("Admin");
      const adminList = await listAdminFaqs();
      const adminPageMetadata = await readAdminPageManager();
      expect(adminList.status).toBe(200);
      expect(adminPageMetadata.status).toBe(200);

      const created = await createAdminFaq(
        makeRequest("POST", { Q: attemptedQuestion, A: "Admin-created test FAQ" })
      );
      expect(created.status).toBe(201);
      const createdBody = await created.json();
      const createdFaqId = createdBody.faq.FaqDetailsid as number;
      ownedFaqIds.push(createdFaqId);
      expect(
        await db.faqDetails.findUniqueOrThrow({ where: { FaqDetailsid: createdFaqId } })
      ).toMatchObject({ Q: attemptedQuestion, A: "Admin-created test FAQ" });

      expect(
        (
          await updateAdminFaq(makeRequest("PUT", { Q: `${attemptedQuestion}_updated` }), {
            params: Promise.resolve({ id: String(createdFaqId) }),
          })
        ).status
      ).toBe(200);
      expect(
        (await db.faqDetails.findUniqueOrThrow({ where: { FaqDetailsid: createdFaqId } })).Q
      ).toBe(`${attemptedQuestion}_updated`);

      expect(
        (
          await deleteAdminFaq(makeRequest("DELETE"), {
            params: Promise.resolve({ id: String(createdFaqId) }),
          })
        ).status
      ).toBe(200);
      expect(await db.faqDetails.count({ where: { FaqDetailsid: createdFaqId } })).toBe(0);

      expect(
        (
          await updateProductAmountLimits(
            makeRequest("PATCH", { minimum_amount: 4.25, maximum_amount: 12.75 }),
            productParams
          )
        ).status
      ).toBe(200);
      expect(
        await db.product.findUniqueOrThrow({
          where: { ProductId: product.ProductId },
          select: { Minimum_Amount: true, Maximum_Amount: true },
        })
      ).toEqual({ Minimum_Amount: 4.25, Maximum_Amount: 12.75 });
    } finally {
      await db.faqDetails.deleteMany({ where: { FaqDetailsid: { in: ownedFaqIds } } });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      expect(await db.faqDetails.count({ where: { FaqDetailsid: { in: ownedFaqIds } } })).toBe(0);
      expect(await db.product.count({ where: { ProductId: product.ProductId } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("restricts the global warranty expiry sweep to Admin", async () => {
    const branchUser = await db.client.findFirstOrThrow({
      where: { Username: usernames.Branch },
      select: { UserID: true },
    });
    const publicUser = await db.client.findFirstOrThrow({
      where: { Username: usernames.Public },
      select: { UserID: true },
    });
    const [branchA, branchB] = await Promise.all([
      db.branch.create({ data: { UserID: branchUser.UserID, name: `qa_expiry_a_${suffix}` } }),
      db.branch.create({ data: { UserID: publicUser.UserID, name: `qa_expiry_b_${suffix}` } }),
    ]);
    const productA = await db.product.create({ data: { Name: `qa_expiry_a_${suffix}` } });
    const productB = await db.product.create({ data: { Name: `qa_expiry_b_${suffix}` } });
    const invoiceA = await db.invoice.create({ data: { Fullname: `qa_expiry_a_${suffix}` } });
    const invoiceB = await db.invoice.create({ data: { Fullname: `qa_expiry_b_${suffix}` } });
    const detailA = await db.invoice_Details.create({
      data: { Invoiceid: invoiceA.Invoiceid, ProductId: productA.ProductId, quantity: 1 },
    });
    const detailB = await db.invoice_Details.create({
      data: { Invoiceid: invoiceB.Invoiceid, ProductId: productB.ProductId, quantity: 1 },
    });
    const [warrantyA, warrantyB] = await Promise.all([
      db.warranty.create({
        data: {
          userid: branchUser.UserID,
          invoicedetailid: detailA.Invoice_Details,
          branchid: branchA.branchid,
          warrantycode: `qa-expiry-a-${suffix}`,
          ProductId: productA.ProductId,
          startdate: "2000-01-01",
          expirydate: "2000-01-02",
          status: "Active",
        },
      }),
      db.warranty.create({
        data: {
          userid: publicUser.UserID,
          invoicedetailid: detailB.Invoice_Details,
          branchid: branchB.branchid,
          warrantycode: `qa-expiry-b-${suffix}`,
          ProductId: productB.ProductId,
          startdate: "2000-01-01",
          expirydate: "2000-01-02",
          status: "Active",
        },
      }),
    ]);
    const warrantyIds = [warrantyA.warrantyid, warrantyB.warrantyid];

    const loginAs = async (role: "Admin" | "Branch" | "Public") => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
    };

    try {
      cookieContext.accessToken = "";
      expect((await checkWarrantyStatus()).status).toBe(401);

      await loginAs("Branch");
      const branchSweep = await checkWarrantyStatus();
      expect.soft(branchSweep.status).toBe(403);
      expect
        .soft(
          await db.warranty.findMany({
            where: { warrantyid: { in: warrantyIds } },
            select: { warrantyid: true, status: true },
            orderBy: { warrantyid: "asc" },
          })
        )
        .toEqual(
          expect.arrayContaining([
            { warrantyid: warrantyA.warrantyid, status: "Active" },
            { warrantyid: warrantyB.warrantyid, status: "Active" },
          ])
        );

      await loginAs("Admin");
      expect((await checkWarrantyStatus()).status).toBe(200);
      expect(
        await db.warranty.findMany({
          where: { warrantyid: { in: warrantyIds } },
          select: { warrantyid: true, status: true },
          orderBy: { warrantyid: "asc" },
        })
      ).toEqual(
        expect.arrayContaining([
          { warrantyid: warrantyA.warrantyid, status: "Expired" },
          { warrantyid: warrantyB.warrantyid, status: "Expired" },
        ])
      );
    } finally {
      await db.warranty.deleteMany({ where: { warrantyid: { in: warrantyIds } } });
      await db.invoice_Details.deleteMany({
        where: { Invoice_Details: { in: [detailA.Invoice_Details, detailB.Invoice_Details] } },
      });
      await db.invoice.deleteMany({
        where: { Invoiceid: { in: [invoiceA.Invoiceid, invoiceB.Invoiceid] } },
      });
      await db.branch.deleteMany({
        where: { branchid: { in: [branchA.branchid, branchB.branchid] } },
      });
      await db.product.deleteMany({
        where: { ProductId: { in: [productA.ProductId, productB.ProductId] } },
      });
      expect(await db.warranty.count({ where: { warrantyid: { in: warrantyIds } } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("protects member, landing-page and existing-grade mutations with real login roles", async () => {
    const member = await db.members.create({
      data: {
        main_pic: "",
        Name: "QA member",
        Role: "QA",
        main_description: "test-owned member",
        Slug: `qa_member_${suffix}`,
      },
    });
    const slider = await db.sliders.create({
      data: { image_URL: "", image_alt: "test-owned slider", link: "/qa" },
    });
    const initialOrder = Number.parseInt(suffix.slice(0, 4), 16);
    const showcase = await db.showcase_products.create({
      data: {
        title: `qa_${suffix}`,
        description: "test-owned showcase row",
        order: initialOrder,
        image: "",
        link: "/qa",
      },
    });
    const product = await db.product.create({ data: { Name: `qa_grade_mutation_${suffix}` } });
    const grade = await db.productGrade.create({
      data: { ProductId: product.ProductId, Grade: "A", Price: 100, discount: 0 },
    });

    const loginAs = async (role: "Admin" | "Branch" | "Public") => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
    };

    const memberParams = { params: Promise.resolve({ id: String(member.Membersid) }) };
    const sliderParams = { params: Promise.resolve({ id: String(slider.id) }) };
    const showcaseParams = { params: Promise.resolve({ id: String(showcase.id) }) };
    const gradeParams = { params: Promise.resolve({ gradeId: String(grade.ProductGradeId) }) };
    const call = (method: string, body?: unknown) =>
      new NextRequest("http://localhost/", {
        method,
        ...(body === undefined
          ? {}
          : {
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }),
      });

    try {
      for (const role of ["Branch", "Public"] as const) {
        await loginAs(role);
        const denied = [
          await deleteMember(call("DELETE"), memberParams),
          await deleteSlider(call("DELETE"), sliderParams),
          await deleteShowcaseProduct(call("DELETE"), showcaseParams),
          await updateShowcaseProduct(call("PATCH", { order: initialOrder + 1 }), showcaseParams),
          await updateExistingProductGrade(call("PUT", { grade: "B", price: 200 }), gradeParams),
          await deleteExistingProductGrade(call("DELETE"), gradeParams),
        ];
        expect(denied.map((response) => response.status)).toEqual(Array(6).fill(403));
        expect(await db.members.count({ where: { Membersid: member.Membersid } })).toBe(1);
        expect(await db.sliders.count({ where: { id: slider.id } })).toBe(1);
        expect(
          await db.showcase_products.findUniqueOrThrow({ where: { id: showcase.id } })
        ).toMatchObject({ order: initialOrder });
        expect(
          await db.productGrade.findUniqueOrThrow({
            where: { ProductGradeId: grade.ProductGradeId },
          })
        ).toMatchObject({ Grade: "A", Price: 100 });
      }

      await loginAs("Admin");
      const orderUpdate = await updateShowcaseProduct(
        call("PATCH", { order: initialOrder + 1 }),
        showcaseParams
      );
      expect(orderUpdate.status).toBe(200);
      expect(
        (await db.showcase_products.findUniqueOrThrow({ where: { id: showcase.id } })).order
      ).toBe(initialOrder + 1);

      const gradeUpdate = await updateExistingProductGrade(
        call("PUT", { grade: "B", price: 200 }),
        gradeParams
      );
      expect(gradeUpdate.status).toBe(200);
      expect(
        await db.productGrade.findUniqueOrThrow({
          where: { ProductGradeId: grade.ProductGradeId },
        })
      ).toMatchObject({ Grade: "B", Price: 200 });

      expect((await deleteMember(call("DELETE"), memberParams)).status).toBe(200);
      expect((await deleteSlider(call("DELETE"), sliderParams)).status).toBe(200);
      expect((await deleteShowcaseProduct(call("DELETE"), showcaseParams)).status).toBe(200);
      expect((await deleteExistingProductGrade(call("DELETE"), gradeParams)).status).toBe(200);
      expect(await db.members.count({ where: { Membersid: member.Membersid } })).toBe(0);
      expect(await db.sliders.count({ where: { id: slider.id } })).toBe(0);
      expect(await db.showcase_products.count({ where: { id: showcase.id } })).toBe(0);
      expect(await db.productGrade.count({ where: { ProductGradeId: grade.ProductGradeId } })).toBe(
        0
      );
    } finally {
      await db.productGrade.deleteMany({ where: { ProductGradeId: grade.ProductGradeId } });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      await db.members.deleteMany({ where: { Membersid: member.Membersid } });
      await db.sliders.deleteMany({ where: { id: slider.id } });
      await db.showcase_products.deleteMany({ where: { id: showcase.id } });
      expect(await db.members.count({ where: { Membersid: member.Membersid } })).toBe(0);
      expect(await db.sliders.count({ where: { id: slider.id } })).toBe(0);
      expect(await db.showcase_products.count({ where: { id: showcase.id } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("restricts warranty-code existence checks to Admin", async () => {
    const loginAs = async (role: "Admin" | "Branch" | "Public") => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
    };
    const check = () =>
      checkWarrantyCode(
        new Request("http://localhost/api/admin/warranty/check", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ warrantycode: `qa-missing-code-${suffix}` }),
        })
      );

    try {
      cookieContext.accessToken = "";
      expect((await check()).status).toBe(401);

      for (const role of ["Branch", "Public"] as const) {
        await loginAs(role);
        expect.soft((await check()).status).toBe(403);
      }

      await loginAs("Admin");
      const response = await check();
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ isUnique: true });
    } finally {
      cookieContext.accessToken = "";
    }
  });

  it("allows only one concurrent public warranty confirmation to claim an active row", async () => {
    const branchUser = await db.client.findFirstOrThrow({
      where: { Username: usernames.Branch },
      select: { UserID: true },
    });
    const branch = await db.branch.create({
      data: { UserID: branchUser.UserID, name: `qa_warranty_race_${suffix}` },
    });
    const product = await db.product.create({ data: { Name: `qa_warranty_race_${suffix}` } });
    const invoice = await db.invoice.create({
      data: { Fullname: `qa_warranty_race_${suffix}`, UserId: branchUser.UserID },
    });
    const detail = await db.invoice_Details.create({
      data: { Invoiceid: invoice.Invoiceid, ProductId: product.ProductId, quantity: 1 },
    });
    const warranty = await db.warranty.create({
      data: {
        userid: branchUser.UserID,
        invoicedetailid: detail.Invoice_Details,
        branchid: branch.branchid,
        warrantycode: `qa-warranty-race-${suffix}`,
        ProductId: product.ProductId,
        startdate: "2026-01-01",
        expirydate: "2099-01-01",
        status: "Active",
      },
    });
    const confirm = () =>
      checkPublicWarranty(
        new Request("http://localhost/api/public/warranty-check", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ warrantycode: warranty.warrantycode, confirm: true }),
        })
      );
    const waitForBlockedUpdates = async () => {
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const blocked = await db.$queryRaw<{ pid: number }[]>`
          SELECT activity.pid
          FROM pg_stat_activity AS activity
          WHERE activity.datname = current_database()
            AND activity.wait_event_type = 'Lock'
            AND activity.query ILIKE '%UPDATE "info"."warranty"%'
        `;
        if (blocked.length >= 2) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error("Both public warranty confirmations did not reach the locked update");
    };
    let responses: Promise<Response>[] = [];

    try {
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT "warrantyid"
          FROM "info"."warranty"
          WHERE "warrantyid" = ${warranty.warrantyid}
          FOR UPDATE
        `;
        responses = [confirm(), confirm()];
        await waitForBlockedUpdates();
      });

      const results = await Promise.all(
        (await Promise.all(responses)).map(async (response) => ({
          status: response.status,
          body: await response.json(),
        }))
      );
      expect(results.map((result) => result.body.status).sort()).toEqual([
        "already_requested",
        "success",
      ]);
      expect(results.every((result) => result.status === 200)).toBe(true);
      expect(await db.warranty.findUnique({ where: { warrantyid: warranty.warrantyid } })).toEqual(
        expect.objectContaining({ status: "Requested" })
      );
    } finally {
      await Promise.allSettled(responses);
      await db.warranty.deleteMany({ where: { warrantyid: warranty.warrantyid } });
      await db.invoice_Details.deleteMany({
        where: { Invoice_Details: detail.Invoice_Details },
      });
      await db.invoice.deleteMany({ where: { Invoiceid: invoice.Invoiceid } });
      await db.branch.deleteMany({ where: { branchid: branch.branchid } });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      expect(await db.warranty.count({ where: { warrantyid: warranty.warrantyid } })).toBe(0);
    }
  });

  it("prevents a Branch user from assigning a warranty to another branch", async () => {
    const branchUser = await db.client.findFirstOrThrow({
      where: { Username: usernames.Branch },
      select: { UserID: true },
    });
    const publicUser = await db.client.findFirstOrThrow({
      where: { Username: usernames.Public },
      select: { UserID: true },
    });
    const branchA = await db.branch.create({
      data: { UserID: branchUser.UserID, name: `qa_warranty_a_${suffix}` },
    });
    const branchB = await db.branch.create({
      data: { UserID: publicUser.UserID, name: `qa_warranty_b_${suffix}` },
    });
    const product = await db.product.create({ data: { Name: `qa_warranty_${suffix}` } });
    const invoice = await db.invoice.create({
      data: { Fullname: `qa_warranty_${suffix}`, UserId: branchUser.UserID },
    });
    const detail = await db.invoice_Details.create({
      data: { Invoiceid: invoice.Invoiceid, ProductId: product.ProductId, quantity: 1 },
    });
    const existingWarranty = await db.warranty.create({
      data: {
        userid: branchUser.UserID,
        invoicedetailid: detail.Invoice_Details,
        branchid: branchA.branchid,
        warrantycode: `qa-warranty-own-${suffix}`,
        ProductId: product.ProductId,
        startdate: "2026-01-01",
        expirydate: "2099-01-01",
        status: "Active",
      },
    });
    const attemptedCode = `qa-warranty-cross-branch-${suffix}`;
    const loginResponse = await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: usernames.Branch, password }),
      })
    );
    expect(loginResponse.status).toBe(200);
    cookieContext.accessToken = (loginResponse as NextResponse).cookies.get("accessToken")!.value;

    try {
      const response = await createWarranty(
        new Request("http://localhost/api/admin/warranty/create", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            invoiceId: invoice.Invoiceid,
            invoiceDetailId: detail.Invoice_Details,
            productId: product.ProductId,
            warrantyData: {
              warrantycode: attemptedCode,
              startdate: "2026-01-02",
              expirydate: "2099-01-01",
              dontReduceStock: true,
              branchId: branchB.branchid,
            },
          }),
        })
      );

      expect(response.status).toBe(403);
      expect(
        await db.warranty.findMany({
          where: { warrantycode: { in: [existingWarranty.warrantycode, attemptedCode] } },
          select: { warrantycode: true, branchid: true },
          orderBy: { warrantycode: "asc" },
        })
      ).toEqual([{ warrantycode: existingWarranty.warrantycode, branchid: branchA.branchid }]);
    } finally {
      await db.warranty.deleteMany({
        where: { warrantycode: { in: [existingWarranty.warrantycode, attemptedCode] } },
      });
      await db.invoice_Details.deleteMany({
        where: { Invoice_Details: detail.Invoice_Details },
      });
      await db.invoice.deleteMany({ where: { Invoiceid: invoice.Invoiceid } });
      await db.branch.deleteMany({
        where: { branchid: { in: [branchA.branchid, branchB.branchid] } },
      });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      expect(
        await db.warranty.count({
          where: { warrantycode: { in: [existingWarranty.warrantycode, attemptedCode] } },
        })
      ).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("restricts warranty detail reads to the invoice owner or Admin", async () => {
    const branchUser = await db.client.findFirstOrThrow({
      where: { Username: usernames.Branch },
      select: { UserID: true },
    });
    const branch = await db.branch.create({
      data: { UserID: branchUser.UserID, name: `qa_warranty_read_${suffix}` },
    });
    const product = await db.product.create({ data: { Name: `qa_warranty_read_${suffix}` } });
    const invoice = await db.invoice.create({
      data: { Fullname: `qa_warranty_read_${suffix}`, UserId: branchUser.UserID },
    });
    const detail = await db.invoice_Details.create({
      data: { Invoiceid: invoice.Invoiceid, ProductId: product.ProductId, quantity: 1 },
    });
    const warranty = await db.warranty.create({
      data: {
        userid: branchUser.UserID,
        invoicedetailid: detail.Invoice_Details,
        branchid: branch.branchid,
        warrantycode: `qa-warranty-read-${suffix}`,
        ProductId: product.ProductId,
        startdate: "2026-01-01",
        expirydate: "2099-01-01",
        status: "Active",
      },
    });

    const read = () =>
      warrantyByInvoiceDetail(
        new Request(`http://localhost/api/warranties/getByInvoiceDetail/${detail.Invoice_Details}`),
        { params: Promise.resolve({ id: String(detail.Invoice_Details) }) }
      );
    const loginAs = async (role: "Admin" | "Branch" | "Public") => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
    };

    try {
      cookieContext.accessToken = "";
      expect((await read()).status).toBe(401);

      await loginAs("Public");
      const foreign = await read();
      expect(foreign.status).toBe(404);
      expect(await foreign.json()).toEqual({ error: "Warranty not found" });

      await loginAs("Branch");
      const owner = await read();
      expect(owner.status).toBe(200);
      expect((await owner.json()).warranty).toMatchObject({
        warrantyid: warranty.warrantyid,
        invoicedetailid: detail.Invoice_Details,
        warrantycode: warranty.warrantycode,
      });

      await loginAs("Admin");
      const admin = await read();
      expect(admin.status).toBe(200);
      expect((await admin.json()).warranty.warrantyid).toBe(warranty.warrantyid);
      expect(await db.warranty.findUnique({ where: { warrantyid: warranty.warrantyid } })).toEqual(
        expect.objectContaining({ status: "Active", warrantycode: warranty.warrantycode })
      );
    } finally {
      await db.warranty.deleteMany({ where: { warrantyid: warranty.warrantyid } });
      await db.invoice_Details.deleteMany({
        where: { Invoice_Details: detail.Invoice_Details },
      });
      await db.invoice.deleteMany({ where: { Invoiceid: invoice.Invoiceid } });
      await db.branch.deleteMany({ where: { branchid: branch.branchid } });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      expect(await db.warranty.count({ where: { warrantyid: warranty.warrantyid } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("prevents a Branch user from updating or deleting another branch's warranty", async () => {
    const branchUser = await db.client.findFirstOrThrow({
      where: { Username: usernames.Branch },
      select: { UserID: true },
    });
    const publicUser = await db.client.findFirstOrThrow({
      where: { Username: usernames.Public },
      select: { UserID: true },
    });
    const [branchA, branchB] = await Promise.all([
      db.branch.create({
        data: { UserID: branchUser.UserID, name: `qa_warranty_edit_a_${suffix}` },
      }),
      db.branch.create({
        data: { UserID: publicUser.UserID, name: `qa_warranty_edit_b_${suffix}` },
      }),
    ]);
    const product = await db.product.create({ data: { Name: `qa_warranty_edit_${suffix}` } });
    const invoice = await db.invoice.create({
      data: { Fullname: `qa_warranty_edit_${suffix}`, UserId: publicUser.UserID },
    });
    const detail = await db.invoice_Details.create({
      data: { Invoiceid: invoice.Invoiceid, ProductId: product.ProductId, quantity: 1 },
    });
    const warranty = await db.warranty.create({
      data: {
        userid: publicUser.UserID,
        invoicedetailid: detail.Invoice_Details,
        branchid: branchB.branchid,
        warrantycode: `qa-warranty-edit-${suffix}`,
        ProductId: product.ProductId,
        startdate: "2026-01-01",
        expirydate: "2099-01-01",
        status: "Active",
      },
    });
    const loginResponse = await login(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: usernames.Branch, password }),
      })
    );
    expect(loginResponse.status).toBe(200);
    cookieContext.accessToken = (loginResponse as NextResponse).cookies.get("accessToken")!.value;

    try {
      const updated = await updateWarranty(
        new Request("http://localhost/api/admin/warranty/update", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            warrantyData: {
              warrantyid: warranty.warrantyid,
              warrantycode: `qa-warranty-edit-attempt-${suffix}`,
              startdate: "2026-02-01",
              expirydate: "2099-02-01",
            },
          }),
        })
      );
      expect(updated.status).toBe(403);

      const deleted = await deleteWarranty(
        new Request("http://localhost/api/admin/warranty/delete", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ warrantyId: warranty.warrantyid }),
        })
      );
      expect(deleted.status).toBe(403);
      expect(await db.warranty.findUnique({ where: { warrantyid: warranty.warrantyid } })).toEqual(
        expect.objectContaining({
          warrantyid: warranty.warrantyid,
          warrantycode: warranty.warrantycode,
          branchid: branchB.branchid,
          status: "Active",
        })
      );
      expect(
        await db.branch.findMany({
          where: { branchid: { in: [branchA.branchid, branchB.branchid] } },
        })
      ).toHaveLength(2);
    } finally {
      await db.warranty.deleteMany({ where: { warrantyid: warranty.warrantyid } });
      await db.invoice_Details.deleteMany({
        where: { Invoice_Details: detail.Invoice_Details },
      });
      await db.invoice.deleteMany({ where: { Invoiceid: invoice.Invoiceid } });
      await db.branch.deleteMany({
        where: { branchid: { in: [branchA.branchid, branchB.branchid] } },
      });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      expect(await db.warranty.count({ where: { warrantyid: warranty.warrantyid } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("allows only Admin to replace activity content", async () => {
    const activity = await db.master_activity.create({ data: { title: `qa_activity_${suffix}` } });
    const detail = await db.details_activity.create({
      data: { activityID: activity.id, description: `qa activity detail ${suffix}` },
    });
    const submit = (title: string, description: string) =>
      updateActivities(
        new NextRequest("http://localhost/api/activities", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify([
            {
              id: activity.id,
              title,
              Details_activity: [{ id: detail.id, description }],
            },
          ]),
        })
      );
    const loginAs = async (role: "Admin" | "Branch" | "Public") => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
    };

    try {
      cookieContext.accessToken = "";
      expect((await submit(`qa_attempt_anon_${suffix}`, `attempt_anon_${suffix}`)).status).toBe(
        401
      );

      for (const role of ["Branch", "Public"] as const) {
        await loginAs(role);
        expect(
          (await submit(`qa_attempt_${role}_${suffix}`, `attempt_${role}_${suffix}`)).status
        ).toBe(403);
        expect(await db.master_activity.findUnique({ where: { id: activity.id } })).toEqual(
          expect.objectContaining({ title: `qa_activity_${suffix}` })
        );
        expect(await db.details_activity.findUnique({ where: { id: detail.id } })).toEqual(
          expect.objectContaining({ description: `qa activity detail ${suffix}` })
        );
      }

      await loginAs("Admin");
      expect(
        (await submit(`qa_activity_admin_${suffix}`, `qa activity admin ${suffix}`)).status
      ).toBe(200);
      expect(await db.master_activity.findUnique({ where: { id: activity.id } })).toEqual(
        expect.objectContaining({ title: `qa_activity_admin_${suffix}` })
      );
      expect(await db.details_activity.findUnique({ where: { id: detail.id } })).toEqual(
        expect.objectContaining({ description: `qa activity admin ${suffix}` })
      );
    } finally {
      await db.details_activity.deleteMany({ where: { id: detail.id } });
      await db.master_activity.deleteMany({ where: { id: activity.id } });
      expect(await db.master_activity.count({ where: { id: activity.id } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("allows only Admin to mutate inventory through legacy warehouse APIs", async () => {
    const warehouseName = `qa_legacy_warehouse_${suffix}`;
    const product = await db.product.create({ data: { Name: `qa_legacy_warehouse_${suffix}` } });
    let warehouseId: number | undefined;
    let warehouseProductId: number | undefined;
    const loginAs = async (role: "Admin" | "Branch" | "Public") => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
    };
    const createWarehouse = () =>
      createLegacyWarehouse(
        new NextRequest("http://localhost/api/warehouses", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: warehouseName, location: "QA" }),
        })
      );
    const addProduct = (quantity: number) =>
      addLegacyWarehouseProduct(
        new NextRequest("http://localhost/api/warehouses/products", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            warehouseid: warehouseId,
            ProductId: product.ProductId,
            quantity,
          }),
        })
      );
    const updateProduct = (quantity: number) =>
      updateLegacyWarehouseProduct(
        new NextRequest("http://localhost/api/warehouses/products", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ warehouseproductid: warehouseProductId, quantity }),
        })
      );

    try {
      cookieContext.accessToken = "";
      expect((await createWarehouse()).status).toBe(401);

      for (const role of ["Branch", "Public"] as const) {
        await loginAs(role);
        expect((await createWarehouse()).status).toBe(403);
        expect(await db.warehouse.count({ where: { name: warehouseName } })).toBe(0);
      }

      await loginAs("Admin");
      const createdWarehouse = await createWarehouse();
      expect(createdWarehouse.status).toBe(200);
      warehouseId = (await createdWarehouse.json()).warehouseid as number;

      cookieContext.accessToken = "";
      expect((await addProduct(5)).status).toBe(401);
      for (const role of ["Branch", "Public"] as const) {
        await loginAs(role);
        expect((await addProduct(5)).status).toBe(403);
        expect(
          await db.warehouseproduct.count({
            where: { warehouseid: warehouseId, ProductId: product.ProductId },
          })
        ).toBe(0);
      }

      await loginAs("Admin");
      const addedProduct = await addProduct(5);
      expect(addedProduct.status).toBe(200);
      warehouseProductId = (await addedProduct.json()).warehouseproductid as number;

      for (const role of ["Branch", "Public"] as const) {
        await loginAs(role);
        expect((await updateProduct(99)).status).toBe(403);
        expect(
          await db.warehouseproduct.findUnique({
            where: { warehouseproductid: warehouseProductId },
          })
        ).toEqual(expect.objectContaining({ quantity: 5 }));
      }

      await loginAs("Admin");
      expect((await updateProduct(9)).status).toBe(200);
      expect(
        await db.warehouseproduct.findUnique({ where: { warehouseproductid: warehouseProductId } })
      ).toEqual(expect.objectContaining({ quantity: 9 }));
    } finally {
      if (warehouseProductId) {
        await db.warehouseproduct.deleteMany({ where: { warehouseproductid: warehouseProductId } });
      }
      if (warehouseId) await db.warehouse.deleteMany({ where: { warehouseid: warehouseId } });
      await db.product.deleteMany({ where: { ProductId: product.ProductId } });
      expect(await db.warehouse.count({ where: { name: warehouseName } })).toBe(0);
      cookieContext.accessToken = "";
    }
  });

  it("does not claim a Branch product request was accepted without a receiver", async () => {
    const branchUser = await db.client.findFirstOrThrow({
      where: { Username: usernames.Branch },
      select: { UserID: true },
    });
    const branch = await db.branch.create({
      data: { UserID: branchUser.UserID, name: `qa_product_request_${suffix}` },
    });
    const makeRequest = () =>
      createProductRequest(
        new Request("http://localhost/api/admin/contact/product-request", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            productId: 1,
            productName: `qa_product_request_${suffix}`,
            quantity: 1,
            message: "Test request without a configured receiver",
            targetBranchId: branch.branchid,
            targetBranchName: branch.name,
          }),
        })
      );
    const loginAs = async (role: "Admin" | "Branch" | "Public") => {
      const response = await login(
        new Request("http://localhost/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: usernames[role], password }),
        })
      );
      expect(response.status).toBe(200);
      cookieContext.accessToken = (response as NextResponse).cookies.get("accessToken")!.value;
    };

    try {
      cookieContext.accessToken = "";
      expect((await makeRequest()).status).toBe(401);

      await loginAs("Public");
      expect((await makeRequest()).status).toBe(403);

      await loginAs("Admin");
      expect((await makeRequest()).status).toBe(403);

      await loginAs("Branch");
      const response = await makeRequest();
      expect(response.status).toBe(501);
      expect(await response.json()).toEqual({
        code: "PRODUCT_REQUEST_UNAVAILABLE",
        error: "ثبت درخواست محصول در سامانه فعال نیست. لطفاً با مدیر سیستم تماس بگیرید.",
      });
      expect(await db.branch.findUnique({ where: { branchid: branch.branchid } })).not.toBeNull();
    } finally {
      cookieContext.accessToken = "";
      await db.branch.deleteMany({ where: { branchid: branch.branchid } });
      expect(await db.branch.findUnique({ where: { branchid: branch.branchid } })).toBeNull();
    }
  });
});
