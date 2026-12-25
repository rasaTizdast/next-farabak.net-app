export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type OverviewDetail = {
  ProductOverviewDetailsId: number;
  Title: string;
  Description: string;
  Img: string;
};
type ProductOverviewDetail = OverviewDetail & { ProductName: string };
type ProductDetailSnapshot = {
  masterDetails: OverviewDetail[];
  associations: Array<{
    id: number;
    ProductOverviewDetailsId: number | null;
    productid: number | null;
    ProductName: string | null;
  }>;
};

const pixelPngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJk0AAAAASUVORK5CYII=";

let categoryId = 0;
let ownProductId = 0;
let foreignProductId = 0;
let overviewDetailIds: number[] = [];

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.intercept("POST", "/api/auth/login").as("detailIntegrityAdminLogin");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@detailIntegrityAdminLogin", { log: false })
      .its("response.statusCode")
      .should("eq", 200);
  });
}

describe("admin product overview-detail integrity", () => {
  beforeEach(() => {
    categoryId = 0;
    ownProductId = 0;
    foreignProductId = 0;
    overviewDetailIds = [];
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (foreignProductId > 0) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${foreignProductId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
    if (ownProductId > 0) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${ownProductId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
    for (const detailId of overviewDetailIds) {
      cy.request({
        method: "DELETE",
        url: `/api/productOverviewDetails/delete/${detailId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
      cy.request(`/api/productOverviewDetails/checkUsage/${detailId}`).then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.deep.equal({ isInUse: false, productsCount: 0 });
      });
    }
    if (categoryId > 0) {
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

  it("rolls back a failed selection replacement, then saves only the requested product", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2edetailintegritycategory${suffix}`;
    const subcategorySlug = `e2edetailintegritysubcategory${suffix}`;
    const ownProductSlug = `e2edetailintegrityown${suffix}`;
    const foreignProductSlug = `e2edetailintegrityforeign${suffix}`;
    const categoryName = `دسته یکپارچگی توضیحات ${suffix}`;
    const subcategoryName = `زیردسته یکپارچگی توضیحات ${suffix}`;
    const ownProductType = `محصول توضیحات اصلی ${suffix}`;
    const foreignProductType = `محصول توضیحات دیگر ${suffix}`;
    const originalTitle = `E2E detail integrity original ${suffix}`;
    const replacementTitle = `E2E detail integrity replacement ${suffix}`;
    const foreignTitle = `E2E detail integrity foreign ${suffix}`;
    const originalDescription = `Original test detail description ${suffix}`;
    const replacementDescription = `Replacement test detail description ${suffix}`;
    const foreignDescription = `Foreign test detail description ${suffix}`;
    const detailFiles = [
      {
        title: originalTitle,
        description: originalDescription,
        fileName: `e2e-detail-original-${suffix}`,
      },
      {
        title: replacementTitle,
        description: replacementDescription,
        fileName: `e2e-detail-replacement-${suffix}`,
      },
      {
        title: foreignTitle,
        description: foreignDescription,
        fileName: `e2e-detail-foreign-${suffix}`,
      },
    ];
    const detailsById = new Map<number, OverviewDetail>();
    let subcategoryId = 0;
    let ownDetailId = 0;
    let replacementDetailId = 0;
    let foreignDetailId = 0;
    let injectMissingDetail = true;

    const createProduct = (type: string, slug: string) =>
      cy.request<ProductCreated>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: type,
          Slug: slug,
          Description: `detail-integrity-${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: `شرح ${type}`,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول یکپارچگی ${suffix}`,
        },
      });

    const replaceAssociations = (productId: number, productName: string, ids: number[]) =>
      cy.request({
        method: "PUT",
        url: "/api/productOverviewDetails/update",
        body: {
          productId,
          ProductName: productName,
          selectedDetails: ids.map((id) => ({ ProductOverviewDetailsId: id })),
        },
      });

    const readIntegritySnapshot = () =>
      cy.task<ProductDetailSnapshot>("admin:product-detail-integrity-snapshot", {
        products: [
          { id: ownProductId, slug: ownProductSlug },
          { id: foreignProductId, slug: foreignProductSlug },
        ],
        details: overviewDetailIds.map((id) => ({
          id,
          title: detailsById.get(id)?.Title,
        })),
      });

    const assertDetailState = (
      stage: string,
      getOwnIds: () => number[],
      getForeignIds: () => number[]
    ) =>
      cy.then(() => {
        const ownIds = getOwnIds();
        const foreignIds = getForeignIds();
        const apiDetail = (id: number, productName: string): ProductOverviewDetail => {
          const detail = detailsById.get(id);
          expect(detail, `${stage}: tracked master detail ${id}`).not.to.equal(undefined);
          return {
            ProductOverviewDetailsId: id,
            Title: detail!.Title,
            Description: detail!.Description,
            Img: detail!.Img,
            ProductName: productName,
          };
        };
        const expectedOwn = ownIds.map((id) => apiDetail(id, ownProductType));
        const expectedForeign = foreignIds.map((id) => apiDetail(id, foreignProductType));
        const expectedAssociations = [
          ...ownIds.map((id) => ({
            ProductOverviewDetailsId: id,
            productid: ownProductId,
            ProductName: ownProductType,
          })),
          ...foreignIds.map((id) => ({
            ProductOverviewDetailsId: id,
            productid: foreignProductId,
            ProductName: foreignProductType,
          })),
        ].sort(
          (left, right) =>
            left.productid - right.productid ||
            (left.ProductOverviewDetailsId ?? 0) - (right.ProductOverviewDetailsId ?? 0)
        );
        let apiOwnDetails: ProductOverviewDetail[] = [];
        let apiForeignDetails: ProductOverviewDetail[] = [];
        return cy
          .request<ProductOverviewDetail[]>(
            `/api/productOverviewDetails/getProductOverviewDetails/${ownProductId}`
          )
          .then(({ status, body }) => {
            expect(status, `${stage}: own overview-detail API read`).to.equal(200);
            apiOwnDetails = body;
          })
          .then(() =>
            cy.request<ProductOverviewDetail[]>(
              `/api/productOverviewDetails/getProductOverviewDetails/${foreignProductId}`
            )
          )
          .then(({ status, body }) => {
            expect(status, `${stage}: second product API read`).to.equal(200);
            apiForeignDetails = body;
          })
          .then(() => readIntegritySnapshot())
          .then(({ masterDetails, associations }) => {
            expect(apiOwnDetails, `${stage}: own API records`).to.deep.equal(expectedOwn);
            expect(apiForeignDetails, `${stage}: second product API records`).to.deep.equal(
              expectedForeign
            );
            expect(
              masterDetails.map(({ ProductOverviewDetailsId, Title }) => ({
                ProductOverviewDetailsId,
                Title,
              }))
            ).to.deep.equal(
              [...detailsById.values()]
                .map(({ ProductOverviewDetailsId, Title }) => ({
                  ProductOverviewDetailsId,
                  Title,
                }))
                .sort(
                  (left, right) => left.ProductOverviewDetailsId - right.ProductOverviewDetailsId
                )
            );
            expect(
              associations.map(({ ProductOverviewDetailsId, productid, ProductName }) => ({
                ProductOverviewDetailsId,
                productid,
                ProductName,
              }))
            ).to.deep.equal(expectedAssociations);
          });
      });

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
          seoTitle: `عنوان دسته ${suffix}`,
          seoDescription: `شرح دسته ${suffix}`,
          seoKeywords: [`detailintegrity${suffix}`],
        },
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      categoryId = body.category.CategoryID;
      expect(categoryId).to.be.greaterThan(0);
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
            parentCategoryId: categoryId,
            seoTitle: `عنوان زیردسته ${suffix}`,
            seoDescription: `شرح زیردسته ${suffix}`,
            seoKeywords: [`detailintegritysub${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
    });

    cy.request<{ savedDetails: OverviewDetail[] }>({
      method: "POST",
      url: "/api/productOverviewDetails/create",
      body: {
        overviewDetails: detailFiles.map((detail) => ({
          title: detail.title,
          description: detail.description,
          image: {
            base64: pixelPngBase64,
            contentType: "image/png",
            fileName: detail.fileName,
          },
        })),
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      expect(body.savedDetails).to.have.length(3);
      body.savedDetails.forEach((detail) =>
        detailsById.set(detail.ProductOverviewDetailsId, detail)
      );
      overviewDetailIds = body.savedDetails.map((detail) => detail.ProductOverviewDetailsId);
      expect(new Set(overviewDetailIds).size).to.equal(3);
      ownDetailId =
        body.savedDetails.find((detail) => detail.Title === originalTitle)
          ?.ProductOverviewDetailsId ?? 0;
      replacementDetailId =
        body.savedDetails.find((detail) => detail.Title === replacementTitle)
          ?.ProductOverviewDetailsId ?? 0;
      foreignDetailId =
        body.savedDetails.find((detail) => detail.Title === foreignTitle)
          ?.ProductOverviewDetailsId ?? 0;
      expect(ownDetailId).to.be.greaterThan(0);
      expect(replacementDetailId).to.be.greaterThan(0);
      expect(foreignDetailId).to.be.greaterThan(0);
    });

    cy.then(() => createProduct(ownProductType, ownProductSlug)).then(({ status, body }) => {
      expect(status).to.equal(201);
      ownProductId = body.ProductId;
      expect(ownProductId).to.be.greaterThan(0);
    });
    cy.then(() => createProduct(foreignProductType, foreignProductSlug)).then(
      ({ status, body }) => {
        expect(status).to.equal(201);
        foreignProductId = body.ProductId;
        expect(foreignProductId).to.be.greaterThan(0);
        expect(foreignProductId).not.to.equal(ownProductId);
      }
    );

    cy.then(() => replaceAssociations(ownProductId, ownProductType, [ownDetailId]))
      .its("status")
      .should("eq", 200);
    cy.then(() => replaceAssociations(foreignProductId, foreignProductType, [foreignDetailId]))
      .its("status")
      .should("eq", 200);
    assertDetailState(
      "initial state",
      () => [ownDetailId],
      () => [foreignDetailId]
    );

    const missingDetailId = 2147483000;
    cy.intercept("PUT", "/api/productOverviewDetails/update", (request) => {
      if (request.body?.productId === ownProductId && injectMissingDetail) {
        injectMissingDetail = false;
        request.body.selectedDetails = [
          ...request.body.selectedDetails,
          { ProductOverviewDetailsId: missingDetailId },
        ];
      }
      request.continue();
    }).as("replaceProductOverviewDetails");

    cy.visit("/admin/products");
    cy.contains("td", ownProductType, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${ownProductType}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.contains('[role="dialog"] h4', originalTitle)
      .scrollIntoView()
      .parent()
      .contains("button", "انتخاب شده")
      .click();
    cy.contains('[role="dialog"] h4', originalTitle)
      .parent()
      .contains("button", "انتخاب")
      .should("be.visible");
    cy.contains('[role="dialog"] h4', replacementTitle)
      .scrollIntoView()
      .parent()
      .contains("button", "انتخاب")
      .click();
    cy.contains('[role="dialog"] h4', replacementTitle)
      .parent()
      .contains("button", "انتخاب شده")
      .should("be.visible");
    cy.get('[role="dialog"] button[type="submit"]', { timeout: 15000 })
      .should("be.enabled")
      .click();

    cy.wait("@replaceProductOverviewDetails").then(({ request, response }) => {
      expect(request.body.productId).to.equal(ownProductId);
      const selectedIds = request.body.selectedDetails.map(
        (detail: { ProductOverviewDetailsId: number }) => detail.ProductOverviewDetailsId
      );
      expect(selectedIds).to.include(replacementDetailId);
      expect(selectedIds).to.include(missingDetailId);
      expect(selectedIds).not.to.include(ownDetailId);
      expect(response?.statusCode).to.equal(500);
    });
    cy.get("body").should("contain.text", "ممکن است بخشی از تغییرات قبلاً ذخیره شده باشد");
    cy.contains('[role="dialog"] h4', originalTitle)
      .scrollIntoView()
      .parent()
      .contains("button", "انتخاب")
      .should("be.visible");
    cy.contains('[role="dialog"] h4', replacementTitle)
      .scrollIntoView()
      .parent()
      .contains("button", "انتخاب شده")
      .should("be.visible");
    assertDetailState(
      "after failed replacement",
      () => [ownDetailId],
      () => [foreignDetailId]
    );

    cy.get('[role="dialog"] button[type="submit"]').should("be.enabled").click();
    cy.wait("@replaceProductOverviewDetails").then(({ request, response }) => {
      expect(request.body.productId).to.equal(ownProductId);
      expect(
        request.body.selectedDetails.map(
          (detail: { ProductOverviewDetailsId: number }) => detail.ProductOverviewDetailsId
        )
      ).to.deep.equal([replacementDetailId]);
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    assertDetailState(
      "after successful retry",
      () => [replacementDetailId],
      () => [foreignDetailId]
    );
  });
});
