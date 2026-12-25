export {};

type LoginRole = "admin" | "branchA" | "public";
type ExpectedRole = "Admin" | "Branch" | "Public";
type AuthProfile = { userId: number; role: string };
type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type WarehouseCreated = { warehouseid: number; name: string; location: string };
type WarehouseProductRow = {
  warehouseproductid: number;
  ProductId: number;
  quantity: number;
};
type WarehouseList = {
  items: Array<{ warehouseid: number; name: string; location: string }>;
  total: number;
};
type DeniedRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
  body?: Record<string, unknown>;
};

const owned = { categoryId: 0, productId: 0, warehouseId: 0, warehouseProductId: 0 };

function verifyLiveProfile(expectedUserId: number, expectedRole: ExpectedRole) {
  return cy
    .request<{ user: AuthProfile | null }>({ url: "/api/auth/profile", log: false })
    .then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.user).to.not.equal(null);
      expect(body.user?.userId).to.equal(expectedUserId);
      expect(body.user?.role).to.equal(expectedRole);
    });
}

function loginThroughApi(role: LoginRole, expectedRole: ExpectedRole) {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.task<number>("admin:user-id", role, { log: false }))
    .then((userId) =>
      cy
        .task<{ username: string; password: string }>("admin:credentials", role, { log: false })
        .then(({ username, password }) =>
          cy
            .request({
              method: "POST",
              url: "/api/auth/login",
              body: { username, password },
              log: false,
            })
            .then(({ status, body }) => {
              expect(status).to.equal(200);
              expect(body.role).to.equal(expectedRole);
              return verifyLiveProfile(userId, expectedRole).then(() => userId);
            })
        )
    );
}

function assertAdminWarehouseRoutesDenied(
  warehouseId: number,
  productId: number,
  warehouseProductId: number,
  suffix: string
) {
  const requests: DeniedRequest[] = [
    { method: "GET", url: "/api/admin/warehouses?page=1&limit=20" },
    { method: "GET", url: `/api/admin/warehouses/${warehouseId}` },
    { method: "GET", url: `/api/admin/warehouses/${warehouseId}/products` },
    { method: "GET", url: `/api/admin/warehouses/product-quantity/${productId}` },
    {
      method: "POST",
      url: "/api/admin/warehouses",
      body: { name: `denied warehouse ${suffix}`, location: "denied" },
    },
    {
      method: "PUT",
      url: `/api/admin/warehouses/${warehouseId}`,
      body: { location: `denied ${suffix}` },
    },
    {
      method: "POST",
      url: `/api/admin/warehouses/${warehouseId}/products`,
      body: { productId, quantity: 2, ProductGradeId: null },
    },
    {
      method: "PUT",
      url: `/api/admin/warehouses/${warehouseId}/products/${warehouseProductId}`,
      body: { quantity: 99 },
    },
    {
      method: "DELETE",
      url: `/api/admin/warehouses/${warehouseId}/products/${warehouseProductId}`,
    },
    { method: "DELETE", url: `/api/admin/warehouses/${warehouseId}` },
  ];

  requests.forEach((request) => {
    cy.request({ ...request, failOnStatusCode: false, log: false }).then(({ status }) => {
      expect(status, `${request.method} ${request.url}`).to.equal(403);
    });
  });
}

function deleteOwnedRecord(url: string, method: "DELETE", body?: Record<string, unknown>) {
  return cy
    .request({ method, url, body, failOnStatusCode: false, log: false })
    .then(({ status }) => expect([200, 404]).to.include(status));
}

describe("warehouse Admin-route role ownership", () => {
  beforeEach(() => {
    owned.categoryId = 0;
    owned.productId = 0;
    owned.warehouseId = 0;
    owned.warehouseProductId = 0;
    cy.visit("/");
    cy.clearCookies({ log: false });
    cy.clearLocalStorage({ log: false });
    cy.window({ log: false }).then((window) => window.sessionStorage.clear());
  });

  afterEach(() => {
    if (!owned.categoryId && !owned.productId && !owned.warehouseId) return;
    loginThroughApi("admin", "Admin")
      .then(() => {
        if (!owned.warehouseId || !owned.warehouseProductId) return;
        return deleteOwnedRecord(
          `/api/admin/warehouses/${owned.warehouseId}/products/${owned.warehouseProductId}`,
          "DELETE"
        );
      })
      .then(() => {
        if (!owned.warehouseId) return;
        return deleteOwnedRecord(`/api/admin/warehouses/${owned.warehouseId}`, "DELETE");
      })
      .then(() => {
        if (!owned.productId) return;
        return deleteOwnedRecord(`/api/admin/products/${owned.productId}`, "DELETE");
      })
      .then(() => {
        if (!owned.categoryId) return;
        return deleteOwnedRecord("/api/categories/delete", "DELETE", {
          categoryId: owned.categoryId,
        });
      })
      .then(() => {
        if (!owned.warehouseId) return;
        return cy
          .request({
            url: `/api/admin/warehouses/${owned.warehouseId}`,
            failOnStatusCode: false,
            log: false,
          })
          .then(({ status }) => expect(status).to.equal(404));
      });
  });

  it("denies Public and Branch reads and writes without changing exact warehouse stock", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categoryName = `دسته دسترسی انبار ${suffix}`;
    const categorySlug = `e2ewhauth${suffix}`;
    const subcategoryName = `زیردسته دسترسی انبار ${suffix}`;
    const subcategorySlug = `e2ewhauthsub${suffix}`;
    const productName = `محصول دسترسی انبار ${suffix}`;
    const productSlug = `e2ewhauthproduct${suffix}`;
    const warehouseName = `E2E warehouse auth ${suffix}`;
    const warehouseLocation = `Location ${suffix}`;
    let subcategoryId = 0;
    let warehouseProductId = 0;
    let baselineWarehouses: WarehouseList["items"] = [];
    let baselineTotal = 0;

    loginThroughApi("admin", "Admin");
    cy.request<WarehouseList>("/api/admin/warehouses?page=1&limit=100").then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include({ page: 1, limit: 100 });
      expect(body.items).to.be.an("array");
      expect(body.total).to.be.at.least(body.items.length);
      expect(body.items.some((warehouse) => warehouse.name === warehouseName)).to.equal(false);
      baselineWarehouses = body.items.map((warehouse) => ({ ...warehouse }));
      baselineTotal = body.total;
    });
    cy.then(() =>
      cy.request<CategoryCreated>({
        method: "POST",
        url: "/api/categories/createCategory",
        body: {
          type: "Category",
          data: {
            name: categoryName,
            slug: categorySlug,
            available: true,
            seoTitle: categoryName,
            seoDescription: categoryName,
            seoKeywords: [suffix],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      owned.categoryId = body.category.CategoryID;
      expect(owned.categoryId).to.be.greaterThan(0);
    });
    cy.then(() =>
      cy.request<SubcategoryCreated>({
        method: "POST",
        url: "/api/categories/createSubcategory",
        body: {
          type: "Subcategory",
          data: {
            name: subcategoryName,
            slug: subcategorySlug,
            available: true,
            parentCategoryId: owned.categoryId,
            seoTitle: subcategoryName,
            seoDescription: subcategoryName,
            seoKeywords: [suffix],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
    });
    cy.then(() =>
      cy.request<ProductCreated>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: productName,
          Slug: productSlug,
          Description: `warehouse-auth-${suffix}`,
          CategoryId: owned.categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: `شرح ${productName}`,
          SEO_Title: productName,
          SEO_Description: productName,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      owned.productId = body.ProductId;
      expect(owned.productId).to.be.greaterThan(0);
    });
    cy.request<WarehouseCreated>({
      method: "POST",
      url: "/api/admin/warehouses",
      body: { name: warehouseName, location: warehouseLocation },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      expect(body).to.include({ name: warehouseName, location: warehouseLocation });
      owned.warehouseId = body.warehouseid;
      expect(owned.warehouseId).to.be.greaterThan(0);
    });
    cy.then(() =>
      cy.request<WarehouseProductRow>({
        method: "POST",
        url: `/api/admin/warehouses/${owned.warehouseId}/products`,
        body: { productId: owned.productId, quantity: 7, ProductGradeId: null },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      expect(body).to.include({ ProductId: owned.productId, quantity: 7 });
      warehouseProductId = body.warehouseproductid;
      owned.warehouseProductId = warehouseProductId;
      expect(warehouseProductId).to.be.greaterThan(0);
    });

    loginThroughApi("public", "Public")
      .then(() =>
        assertAdminWarehouseRoutesDenied(
          owned.warehouseId,
          owned.productId,
          warehouseProductId,
          suffix
        )
      )
      .then(() => loginThroughApi("branchA", "Branch"))
      .then(() =>
        assertAdminWarehouseRoutesDenied(
          owned.warehouseId,
          owned.productId,
          warehouseProductId,
          suffix
        )
      )
      .then(() => loginThroughApi("admin", "Admin"))
      .then(() =>
        cy
          .request<WarehouseList>("/api/admin/warehouses?page=1&limit=100")
          .then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body.total).to.equal(baselineTotal + 1);
            const ownedRows = body.items.filter((item) => item.warehouseid === owned.warehouseId);
            expect(ownedRows).to.have.length(1);
            expect(ownedRows[0]).to.include({
              warehouseid: owned.warehouseId,
              name: warehouseName,
              location: warehouseLocation,
            });
            expect(
              body.items.filter((item) => item.warehouseid !== owned.warehouseId)
            ).to.deep.equal(baselineWarehouses);
            expect(body.items.some((item) => item.name === `denied warehouse ${suffix}`)).to.equal(
              false
            );
          })
      )
      .then(() =>
        cy
          .request<{
            warehouseid: number;
            name: string;
            location: string;
            productCount: number;
            totalQuantity: number;
          }>(`/api/admin/warehouses/${owned.warehouseId}`)
          .then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.include({
              warehouseid: owned.warehouseId,
              name: warehouseName,
              location: warehouseLocation,
              productCount: 1,
              totalQuantity: 7,
            });
          })
      )
      .then(() =>
        cy
          .request<WarehouseProductRow[]>(`/api/admin/warehouses/${owned.warehouseId}/products`)
          .then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.have.length(1);
            expect(body[0]).to.include({
              warehouseproductid: warehouseProductId,
              ProductId: owned.productId,
              quantity: 7,
            });
          })
      )
      .then(() =>
        cy
          .request<{ productId: number; totalQuantity: number }>(
            `/api/admin/warehouses/product-quantity/${owned.productId}`
          )
          .then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.deep.equal({ productId: owned.productId, totalQuantity: 7 });
          })
      );
  });
});
