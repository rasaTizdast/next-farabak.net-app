export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type BranchProductRow = {
  branchproductid: number;
  branchid: number;
  ProductId: number;
  quantity: number;
};

function loginAs(role: "admin" | "branchA" | "public") {
  const expectedRole = role === "admin" ? "Admin" : role === "public" ? "Public" : "Branch";
  return cy
    .visit("/")
    .then(() => cy.clearCookies({ log: false }))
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
              return cy
                .request<{ user: { userId: number; role: string } | null }>({
                  url: "/api/auth/profile",
                  log: false,
                })
                .then(({ status: profileStatus, body: profileBody }) => {
                  expect(profileStatus).to.equal(200);
                  expect(profileBody.user).to.include({ userId, role: expectedRole });
                  return userId;
                });
            })
        )
    );
}

function assertForeignBranchStockDenied(branchId: number, productId: number) {
  const requests = [
    { method: "GET", url: `/api/admin/branches/${branchId}/products` },
    {
      method: "POST",
      url: `/api/admin/branches/${branchId}/products`,
      body: { productId, quantity: 3 },
    },
    {
      method: "PUT",
      url: `/api/admin/branches/${branchId}/products/${productId}`,
      body: { quantity: 99 },
    },
    {
      method: "DELETE",
      url: `/api/admin/branches/${branchId}/products/${productId}`,
    },
  ] as const;

  requests.forEach((request) => {
    cy.request({ ...request, failOnStatusCode: false, log: false }).then(({ status }) => {
      expect(status, `${request.method} ${request.url}`).to.equal(403);
    });
  });
}

describe("branch stock ownership and persistence", () => {
  const owned = { categoryId: 0, productId: 0, branchAId: 0, branchBId: 0 };

  beforeEach(() => {
    owned.categoryId = 0;
    owned.productId = 0;
    owned.branchAId = 0;
    owned.branchBId = 0;
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (!owned.categoryId) return;
    loginAs("admin");

    const removeOwnedBranchRow = (branchId: number) => {
      if (!owned.productId || !branchId) return cy.wrap(null, { log: false });
      return cy
        .request<BranchProductRow[]>({
          url: `/api/admin/branches/${branchId}/products`,
          failOnStatusCode: false,
        })
        .then(({ status, body }) => {
          if (status !== 200 || !Array.isArray(body)) return;
          const row = body.find((candidate) => candidate.ProductId === owned.productId);
          if (!row) return;
          return cy.request({
            method: "DELETE",
            url: `/api/admin/branches/${branchId}/products/${owned.productId}`,
          });
        });
    };

    cy.then(() => removeOwnedBranchRow(owned.branchAId))
      .then(() => removeOwnedBranchRow(owned.branchBId))
      .then(() => {
        if (!owned.productId) return;
        return cy
          .request({
            method: "DELETE",
            url: `/api/admin/products/${owned.productId}`,
            failOnStatusCode: false,
          })
          .then(({ status }) => expect([200, 404]).to.include(status));
      })
      .then(() =>
        cy
          .request({
            method: "DELETE",
            url: "/api/categories/delete",
            body: { categoryId: owned.categoryId },
            failOnStatusCode: false,
          })
          .then(({ status }) => expect([200, 404]).to.include(status))
      );
  });

  it("branch A stock persists while Public and Branch A cannot change Branch B stock", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ebranch${suffix}`;
    const subcategorySlug = `e2ebranchsub${suffix}`;
    const productSlug = `e2ebranchproduct${suffix}`;
    const categoryName = `دسته شعبه آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته شعبه آزمایشی ${suffix}`;
    const productName = `محصول شعبه آزمایشی ${suffix}`;
    let categoryId = 0;
    let productId = 0;
    let branchAId = 0;
    let branchBId = 0;
    let branchARowId = 0;
    let branchBRowId = 0;

    loginAs("admin");
    cy.task<number>("admin:branch-id", "branchA")
      .then((branchId) => {
        branchAId = branchId;
        owned.branchAId = branchId;
        return cy.task<number>("admin:branch-id", "branchB");
      })
      .then((branchId) => {
        branchBId = branchId;
        owned.branchBId = branchId;
        return cy.request<CategoryCreated>({
          method: "POST",
          url: "/api/categories/createCategory",
          body: {
            type: "Category",
            data: {
              name: categoryName,
              slug: categorySlug,
              available: true,
              seoTitle: `عنوان دسته ${suffix}`,
              seoDescription: `شرح دسته ${suffix}`,
              seoKeywords: [`branch${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        categoryId = body.category.CategoryID;
        owned.categoryId = categoryId;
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
              seoKeywords: [`branch-sub${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: productName,
            Slug: productSlug,
            Description: `branch-${suffix}`,
            CategoryId: categoryId,
            CategoryContentId: String(body.subcategory.CategoryContentId),
            Available: true,
            Price: "0",
            Discount: "0",
            Name: `شرح محصول ${suffix}`,
            SEO_Title: `عنوان محصول ${suffix}`,
            SEO_Description: `شرح محصول ${suffix}`,
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        productId = body.ProductId;
        owned.productId = productId;
        return cy.request<BranchProductRow>({
          method: "POST",
          url: `/api/admin/branches/${branchAId}/products`,
          body: { productId, quantity: 6 },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        branchARowId = body.branchproductid;
        return cy.request<BranchProductRow>({
          method: "POST",
          url: `/api/admin/branches/${branchBId}/products`,
          body: { productId, quantity: 11 },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        branchBRowId = body.branchproductid;

        loginAs("branchA");
        cy.visit("/admin/branches/my");
        cy.location("pathname", { timeout: 15000 }).should("eq", "/admin/branches/my");
        cy.contains("h1", "مدیریت شعبه من", { timeout: 15000 }).should("be.visible");
        cy.intercept("PUT", `/api/admin/branches/${branchAId}/products/${productId}`).as(
          "updateOwnBranchStock"
        );
        cy.contains("tr", productName)
          .should("have.length", 1)
          .find("input")
          .should("have.value", "6")
          .clear()
          .type("9")
          .blur();
        cy.wait("@updateOwnBranchStock").then(({ request, response }) => {
          expect(request.body).to.deep.equal({ quantity: 9 });
          expect(response?.statusCode).to.equal(200);
          expect(response?.body).to.include({
            branchproductid: branchARowId,
            branchid: branchAId,
            ProductId: productId,
            quantity: 9,
          });
        });
        cy.get("@updateOwnBranchStock.all").should("have.length", 1);

        assertForeignBranchStockDenied(branchBId, productId);

        cy.reload();
        cy.contains("tr", productName).find("input").should("have.value", "9");
        cy.get('[role="tab"]').contains("فاکتورها و گارانتی‌ها").click();
        cy.get('[role="tab"]').contains("محصولات").click();
        cy.contains("tr", productName).find("input").should("have.value", "9");

        cy.intercept("GET", `/api/admin/branches/product-stock?productId=${productId}`).as(
          "crossBranchStock"
        );
        cy.get("#branch-product-search").click();
        cy.contains(".ant-select-item-option-content", productName).click();
        cy.contains(".branch-product-search button", "جستجو در شعبه‌ها").click();
        cy.wait("@crossBranchStock").then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          const rows = response?.body as Array<{
            branchid: number;
            name: string;
            quantity: number;
          }>;
          expect(rows).to.have.length(2);
          expect(rows.find(({ branchid }) => branchid === branchAId)).to.include({ quantity: 9 });
          const sibling = rows.find(({ branchid }) => branchid === branchBId);
          if (!sibling) throw new Error("Branch B stock row was not returned");
          expect(sibling).to.include({ quantity: 11 });
          cy.contains(".branch-product-search .ant-table-tbody tr", sibling.name).should(
            "contain",
            "11 عدد"
          );
        });

        loginAs("public");
        assertForeignBranchStockDenied(branchBId, productId);

        loginAs("admin");
        cy.request<BranchProductRow[]>(`/api/admin/branches/${branchAId}/products`).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.have.length(1);
            expect(body[0]).to.include({
              branchproductid: branchARowId,
              branchid: branchAId,
              ProductId: productId,
              quantity: 9,
            });
          }
        );
        cy.request<BranchProductRow[]>(`/api/admin/branches/${branchBId}/products`).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.have.length(1);
            expect(body[0]).to.include({
              branchproductid: branchBRowId,
              branchid: branchBId,
              ProductId: productId,
              quantity: 11,
            });
          }
        );
        cy.request<{ productId: number; totalQuantity: number }>(
          `/api/admin/branches/product-quantity/${productId}`
        ).then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body).to.deep.equal({ productId, totalQuantity: 20 });
        });
      });
  });
});
