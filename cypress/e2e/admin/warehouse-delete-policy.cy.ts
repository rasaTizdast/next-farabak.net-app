export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type WarehouseCreated = { warehouseid: number };
type WarehouseProductRow = {
  warehouseproductid: number;
  ProductId: number;
  quantity: number;
};

function loginAsAdmin() {
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.intercept("POST", "/api/auth/login").as("warehousePolicyLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@warehousePolicyLogin", { log: false }).its("response.statusCode").should("eq", 200);
  });
}

function warehouseRow(name: string) {
  return cy.get('[aria-label="فهرست انبارها"] tbody tr').filter(`:contains("${name}")`);
}

describe("used warehouse deletion policy", () => {
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
  const categorySlug = `e2ewhpolicy${suffix}`;
  const subcategorySlug = `e2ewhpolicysub${suffix}`;
  const productSlug = `e2ewhpolicyproduct${suffix}`;
  const categoryName = `دسته سیاست حذف انبار ${suffix}`;
  const subcategoryName = `زیردسته سیاست حذف انبار ${suffix}`;
  const productName = `محصول سیاست حذف انبار ${suffix}`;
  const targetWarehouseName = `E2E انبار مشمول سیاست ${suffix}`;
  const siblingWarehouseName = `E2E انبار همسایه ${suffix}`;
  let categoryId = 0;
  let productId = 0;
  let targetWarehouseId = 0;
  let siblingWarehouseId = 0;
  let targetRowId = 0;
  let siblingRowId = 0;

  beforeEach(() => {
    categoryId = 0;
    productId = 0;
    targetWarehouseId = 0;
    siblingWarehouseId = 0;
    targetRowId = 0;
    siblingRowId = 0;
  });

  afterEach(() => {
    if (targetRowId) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/warehouses/${targetWarehouseId}/products/${targetRowId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
    if (siblingRowId) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/warehouses/${siblingWarehouseId}/products/${siblingRowId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
    if (targetWarehouseId) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/warehouses/${targetWarehouseId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
    if (siblingWarehouseId) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/warehouses/${siblingWarehouseId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
    if (productId) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${productId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
    if (categoryId) {
      cy.request({
        method: "DELETE",
        url: "/api/categories/delete",
        body: { categoryId },
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
  });

  it("rejects deletion with stock and preserves target and sibling inventory", function () {
    this.timeout(180_000);
    loginAsAdmin();
    cy.request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: categoryName,
          slug: categorySlug,
          available: true,
          seoTitle: `عنوان ${suffix}`,
          seoDescription: `شرح ${suffix}`,
          seoKeywords: [`warehouse-policy-${suffix}`],
        },
      },
    })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        categoryId = body.category.CategoryID;
        return cy.request<SubcategoryCreated>({
          method: "POST",
          url: "/api/categories/createSubcategory",
          body: {
            type: "Subcategory",
            data: {
              name: subcategoryName,
              slug: subcategorySlug,
              available: true,
              parentCategoryId: categoryId,
              seoTitle: `عنوان زیردسته ${suffix}`,
              seoDescription: `شرح زیردسته ${suffix}`,
              seoKeywords: [`warehouse-policy-sub-${suffix}`],
            },
          },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(200);
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: productName,
            Slug: productSlug,
            Description: `warehouse-policy-${suffix}`,
            CategoryId: categoryId,
            CategoryContentId: String(body.subcategory.CategoryContentId),
            Available: true,
            Price: "0",
            Discount: "0",
            Name: `شرح ${productName}`,
            SEO_Title: `عنوان ${productName}`,
            SEO_Description: `شرح ${productName}`,
          },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        productId = body.ProductId;
        return cy.request<WarehouseCreated>({
          method: "POST",
          url: "/api/admin/warehouses",
          body: { name: targetWarehouseName, location: `مکان ${suffix}` },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        targetWarehouseId = body.warehouseid;
        return cy.request<WarehouseProductRow>({
          method: "POST",
          url: `/api/admin/warehouses/${targetWarehouseId}/products`,
          body: { productId, quantity: 5, ProductGradeId: null },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        targetRowId = body.warehouseproductid;
        return cy.request<WarehouseCreated>({
          method: "POST",
          url: "/api/admin/warehouses",
          body: { name: siblingWarehouseName, location: `مکان دوم ${suffix}` },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        siblingWarehouseId = body.warehouseid;
        return cy.request<WarehouseProductRow>({
          method: "POST",
          url: `/api/admin/warehouses/${siblingWarehouseId}/products`,
          body: { productId, quantity: 7, ProductGradeId: null },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        siblingRowId = body.warehouseproductid;
        cy.on("window:before:load", (window) => {
          cy.stub(window, "confirm").callsFake((message) => {
            expect(message).to.equal("آیا از حذف این انبار اطمینان دارید؟");
            return true;
          });
        });
        cy.visit("/admin/warehouses");
        warehouseRow(targetWarehouseName).should("have.length", 1);
        cy.intercept("DELETE", `/api/admin/warehouses/${targetWarehouseId}`, {
          statusCode: 409,
          body: {
            success: false,
            code: "WAREHOUSE_HAS_STOCK",
            error:
              "این انبار تا زمانی که موجودی دارد قابل حذف نیست. ابتدا موجودی محصولات را به انبار دیگری منتقل کنید یا آن را از سیستم موجودی خارج کنید.",
            productCount: 1,
            totalQuantity: 5,
          },
        }).as("deleteStockedWarehouse");
        warehouseRow(targetWarehouseName)
          .find(`[aria-label="حذف انبار ${targetWarehouseName}"]`)
          .click();
        cy.wait("@deleteStockedWarehouse").then(({ response }) => {
          expect(response?.statusCode).to.equal(409);
          expect(response?.body).to.include({
            success: false,
            code: "WAREHOUSE_HAS_STOCK",
            productCount: 1,
            totalQuantity: 5,
          });
          expect(response?.body.error).to.contain("تا زمانی که موجودی دارد قابل حذف نیست");
        });
        cy.contains("این انبار تا زمانی که موجودی دارد قابل حذف نیست").should("be.visible");
        warehouseRow(targetWarehouseName).should("have.length", 1);
        warehouseRow(siblingWarehouseName).should("have.length", 1);

        return cy
          .request({
            method: "DELETE",
            url: `/api/admin/warehouses/${targetWarehouseId}`,
            failOnStatusCode: false,
          })
          .then(({ body, status }) => {
            expect(status).to.equal(409);
            expect(body).to.include({
              success: false,
              code: "WAREHOUSE_HAS_STOCK",
              productCount: 1,
              totalQuantity: 5,
            });
          })
          .then(() =>
            cy.request<{
              warehouseid: number;
              productCount: number;
              totalQuantity: number;
            }>(`/api/admin/warehouses/${targetWarehouseId}`)
          );
      })
      .then(({ body, status }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          warehouseid: targetWarehouseId,
          productCount: 1,
          totalQuantity: 5,
        });
        return cy.request<WarehouseProductRow[]>(
          `/api/admin/warehouses/${targetWarehouseId}/products`
        );
      })
      .then(({ body, status }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({
          warehouseproductid: targetRowId,
          ProductId: productId,
          quantity: 5,
          ProductGradeId: null,
        });
        return cy.request<WarehouseProductRow[]>(
          `/api/admin/warehouses/${siblingWarehouseId}/products`
        );
      })
      .then(({ body, status }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({
          warehouseproductid: siblingRowId,
          ProductId: productId,
          quantity: 7,
        });
        return cy.request<{ productId: number; totalQuantity: number }>(
          `/api/admin/warehouses/product-quantity/${productId}`
        );
      })
      .then(({ body, status }) => {
        expect(status).to.equal(200);
        expect(body).to.deep.equal({ productId, totalQuantity: 12 });
      });
  });

  it("rejects deletion when a zero-quantity stock row remains", function () {
    this.timeout(180_000);

    const zeroSuffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const zeroCategoryName = `دسته موجودی صفر ${zeroSuffix}`;
    const zeroCategorySlug = `e2ewhzero${zeroSuffix}`;
    const zeroSubcategoryName = `زیردسته موجودی صفر ${zeroSuffix}`;
    const zeroSubcategorySlug = `e2ewhzerosub${zeroSuffix}`;
    const zeroProductName = `محصول موجودی صفر ${zeroSuffix}`;
    const zeroProductSlug = `e2ewhzeroproduct${zeroSuffix}`;
    const zeroWarehouseName = `E2E انبار موجودی صفر ${zeroSuffix}`;

    loginAsAdmin();
    cy.request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: zeroCategoryName,
          slug: zeroCategorySlug,
          available: true,
          seoTitle: `عنوان ${zeroSuffix}`,
          seoDescription: `شرح ${zeroSuffix}`,
          seoKeywords: [`warehouse-zero-${zeroSuffix}`],
        },
      },
    })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        categoryId = body.category.CategoryID;
        return cy.request<SubcategoryCreated>({
          method: "POST",
          url: "/api/categories/createSubcategory",
          body: {
            type: "Subcategory",
            data: {
              name: zeroSubcategoryName,
              slug: zeroSubcategorySlug,
              available: true,
              parentCategoryId: categoryId,
              seoTitle: `عنوان زیردسته ${zeroSuffix}`,
              seoDescription: `شرح زیردسته ${zeroSuffix}`,
              seoKeywords: [`warehouse-zero-sub-${zeroSuffix}`],
            },
          },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(200);
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: zeroProductName,
            Slug: zeroProductSlug,
            Description: `warehouse-zero-${zeroSuffix}`,
            CategoryId: categoryId,
            CategoryContentId: String(body.subcategory.CategoryContentId),
            Available: true,
            Price: "0",
            Discount: "0",
            Name: `شرح ${zeroProductName}`,
            SEO_Title: `عنوان ${zeroProductName}`,
            SEO_Description: `شرح ${zeroProductName}`,
          },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        productId = body.ProductId;
        return cy.request<WarehouseCreated>({
          method: "POST",
          url: "/api/admin/warehouses",
          body: { name: zeroWarehouseName, location: `مکان ${zeroSuffix}` },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        targetWarehouseId = body.warehouseid;
        return cy.request<WarehouseProductRow>({
          method: "POST",
          url: `/api/admin/warehouses/${targetWarehouseId}/products`,
          body: { productId, quantity: 0, ProductGradeId: null },
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(201);
        targetRowId = body.warehouseproductid;
        return cy.request({
          method: "DELETE",
          url: `/api/admin/warehouses/${targetWarehouseId}`,
          failOnStatusCode: false,
        });
      })
      .then(({ body, status }) => {
        expect(status).to.equal(409);
        expect(body).to.include({
          success: false,
          code: "WAREHOUSE_HAS_STOCK",
          productCount: 1,
          totalQuantity: 0,
        });
        return cy.request<{
          warehouseid: number;
          productCount: number;
          totalQuantity: number;
        }>(`/api/admin/warehouses/${targetWarehouseId}`);
      })
      .then(({ body, status }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          warehouseid: targetWarehouseId,
          productCount: 1,
          totalQuantity: 0,
        });
        return cy.request<WarehouseProductRow[]>(
          `/api/admin/warehouses/${targetWarehouseId}/products`
        );
      })
      .then(({ body, status }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({
          warehouseproductid: targetRowId,
          ProductId: productId,
          quantity: 0,
          ProductGradeId: null,
        });
      });
  });
});
