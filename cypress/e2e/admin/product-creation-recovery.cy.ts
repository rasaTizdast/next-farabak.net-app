export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type ProductBySlug = {
  ProductId: number;
  productSlug: string;
  Type: string;
  Name: string;
  img1: string | null;
  img2: string | null;
};
type ProductSpecRead = { ProductSpecsId: number; Title: string; Description: string };
type ProductOverviewRead = { ProductId: number; ProductName: string; Property1: string };

const pixelPngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJk0AAAAASUVORK5CYII=";

let categoryId = 0;
let productId = 0;
let productCreatedByTest = false;
let productSlug = "";
let productName = "";

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.intercept("POST", "/api/auth/login").as("productRecoveryAdminLogin");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@productRecoveryAdminLogin", { log: false })
      .its("response.statusCode")
      .should("eq", 200);
  });
}

function createCategoryAndSubcategory(suffix: string) {
  const categoryName = `دسته بازیابی محصول ${suffix}`;
  const subcategoryName = `زیردسته بازیابی محصول ${suffix}`;

  return cy
    .request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: categoryName,
          slug: `e2erecoverycategory${suffix}`,
          available: true,
          seoTitle: `دسته بازیابی ${suffix}`,
          seoDescription: `دسته بازیابی محصول ${suffix}`,
          seoKeywords: [`recoverycategory${suffix}`],
        },
      },
    })
    .then(({ status, body }) => {
      expect(status).to.equal(201);
      categoryId = body.category.CategoryID;
      expect(categoryId).to.be.greaterThan(0);

      return cy.request<SubcategoryCreated>({
        method: "POST",
        url: "/api/categories/createSubcategory",
        body: {
          type: "Subcategory",
          data: {
            name: subcategoryName,
            slug: `e2erecoverysubcategory${suffix}`,
            available: true,
            parentCategoryId: categoryId,
            seoTitle: `زیردسته بازیابی ${suffix}`,
            seoDescription: `زیردسته بازیابی محصول ${suffix}`,
            seoKeywords: [`recoverysubcategory${suffix}`],
          },
        },
      });
    })
    .then(({ status, body }) => {
      expect(status).to.equal(200);
      const subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
      return { categoryId, subcategoryId, categoryName };
    });
}

function openWizard(categoryId: number, subcategoryId: number, categoryName: string) {
  cy.intercept("GET", "/api/categories/getAll").as("loadRecoveryCategories");
  cy.visit("/admin/products");
  cy.wait("@loadRecoveryCategories").then(({ response }) => {
    expect(response?.statusCode).to.equal(200);
    const categories = response?.body as Array<{ CategoryID: number; Name: string }>;
    expect(categories.some((category) => category.CategoryID === categoryId)).to.equal(true);
  });

  cy.get("main").contains("h1", "مدیریت محصولات").should("be.visible");
  cy.get('[data-testid="new-product-button"]').click();
  cy.get('[role="dialog"] #new-product-wizard-title').should("be.visible");
  cy.get(`[data-testid="product-category"] option[value="${categoryId}"]`).should(
    "contain.text",
    categoryName
  );

  const suffix = productSlug.replace("e2erecovery", "");
  const shortDescription = `شرح بازیابی محصول ${suffix}`;
  const seoTitle = `عنوان بازیابی ${suffix}`;
  const seoDescription = `توضیح سئوی بازیابی محصول ${suffix}`;
  const keyword = `recovery${suffix}`;

  cy.get('[data-testid="product-name"]').type(productName);
  cy.get('[data-testid="product-slug"]').type(productSlug);
  cy.get('[data-testid="product-category"]').select(String(categoryId));
  cy.get(`[data-testid="subcategory-button-${subcategoryId}"]`).click();
  cy.get('[data-testid="product-small-desc"]').type(shortDescription);
  cy.get('[data-testid="product-seo-title"]').type(seoTitle);
  cy.get('[data-testid="product-seo-desc"]').type(seoDescription);
  cy.get('[data-testid="product-keywords"]').type(`${keyword}{enter}`);
  cy.get('[data-testid="product-banner-image"]').selectFile(
    {
      contents: Cypress.Buffer.from(pixelPngBase64, "base64"),
      fileName: `banner-${suffix}.png`,
      mimeType: "image/png",
    },
    { force: true }
  );
  cy.get('[data-testid="product-transparent-image"]').selectFile(
    {
      contents: Cypress.Buffer.from(pixelPngBase64, "base64"),
      fileName: `mini-${suffix}.png`,
      mimeType: "image/png",
    },
    { force: true }
  );

  cy.get('[aria-label="مرحله 2: بررسی محصول"]').click();
  cy.get('[data-testid="add-feature-button"]').click();
  cy.get('[data-testid="product-feature-0"]').type(`ویژگی بازیابی ${suffix}`);
}

function attemptAnotherSubmit() {
  cy.get("#new-product-form").then(($form) => {
    $form[0].dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

describe("admin product creation recovery", () => {
  beforeEach(() => {
    categoryId = 0;
    productId = 0;
    productCreatedByTest = false;
    productSlug = "";
    productName = "";

    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (productCreatedByTest && productSlug) {
      cy.request<ProductBySlug>({
        url: `/api/products/getProductBySlug/${productSlug}`,
        failOnStatusCode: false,
        retryOnNetworkFailure: false,
        retryOnStatusCodeFailure: false,
      }).then(({ status, body }) => {
        if (status === 404) return;

        expect(status, "unique product cleanup read").to.equal(200);
        expect(body.productSlug, "exact unique product slug").to.equal(productSlug);
        expect(body.Type, "exact unique product type").to.equal(productName);
        expect(body.ProductId, "positive product ID").to.be.a("number").and.greaterThan(0);
        if (productId > 0)
          expect(body.ProductId, "captured created product ID").to.equal(productId);

        const ownedProductId = body.ProductId;
        return cy
          .request({
            method: "DELETE",
            url: "/api/s3/delete",
            body: { type: "productImages", productId: ownedProductId },
            failOnStatusCode: false,
            retryOnNetworkFailure: false,
            retryOnStatusCodeFailure: false,
          })
          .then(({ status: storageStatus }) => {
            expect(storageStatus, "exact product-owned image-prefix cleanup").to.equal(200);
            return cy.request({
              method: "DELETE",
              url: `/api/admin/products/${ownedProductId}`,
              failOnStatusCode: false,
              retryOnNetworkFailure: false,
              retryOnStatusCodeFailure: false,
            });
          })
          .then(({ status: deleteStatus }) => {
            expect(deleteStatus, "exact product cleanup").to.equal(200);
            return cy.request({
              url: `/api/products/getProductBySlug/${productSlug}`,
              failOnStatusCode: false,
              retryOnNetworkFailure: false,
              retryOnStatusCodeFailure: false,
            });
          })
          .then(({ status: afterCleanupStatus }) => {
            expect(afterCleanupStatus, "deleted product is absent by exact slug").to.equal(404);
          });
      });
    }

    if (categoryId > 0) {
      cy.request({
        method: "DELETE",
        url: "/api/categories/delete",
        body: { categoryId },
        failOnStatusCode: false,
        retryOnNetworkFailure: false,
        retryOnStatusCodeFailure: false,
      })
        .its("status")
        .should("eq", 200);
    }
  });

  it("reports an incomplete product after its specification save fails", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    productSlug = `e2erecovery${suffix}`;
    productName = `محصول بازیابی ناقص ${suffix}`;
    const featureText = `ویژگی بازیابی ${suffix}`;
    const specTitle = `مشخصه بازیابی ${suffix}`;
    const specDescription = `توضیح مشخصه بازیابی ${suffix}`;

    loginAsAdmin();
    createCategoryAndSubcategory(suffix).then(
      ({ categoryId: createdCategoryId, subcategoryId, categoryName }) => {
        openWizard(createdCategoryId, subcategoryId, categoryName);
        cy.get('[aria-label="مرحله 5: مشخصات"]').click();
        cy.get('[data-testid="add-spec-button"]').click();
        cy.get('[data-testid="spec-title-0"]').type(specTitle);
        cy.get('[data-testid="spec-description-0"]').type(specDescription);
        cy.get('[aria-label="مرحله 7: پیش‌نمایش"]').click();

        cy.intercept("POST", "/api/admin/products/createNewProduct", (request) => {
          request.continue((response) => {
            if (request.body.Slug !== productSlug) return;
            expect(response.statusCode, "real product create response").to.equal(201);
            productId = Number((response.body as ProductCreated).ProductId);
            expect(productId, "captured persisted product ID").to.be.greaterThan(0);
            productCreatedByTest = true;
          });
        }).as("createPartialProduct");
        cy.intercept("PATCH", "/api/admin/products/*/updateImages").as("savePartialProductImages");
        cy.intercept("POST", "/api/productOverview").as("savePartialProductOverview");
        cy.intercept("POST", "/api/specs", (request) => {
          const specs = request.body as Array<{ ProductId?: number }>;
          if (Array.isArray(specs) && specs.some((spec) => spec.ProductId === productId)) {
            request.reply({
              statusCode: 503,
              body: { error: "Injected product specification save failure" },
            });
            return;
          }
          request.continue();
        }).as("savePartialProductSpecs");

        cy.get('[data-testid="create-product-button"]').click();
        cy.wait("@createPartialProduct").then(({ request, response }) => {
          expect(request.body.Slug).to.equal(productSlug);
          expect(response?.statusCode).to.equal(201);
          expect((response?.body as ProductCreated).ProductId).to.equal(productId);
        });
        cy.wait("@savePartialProductImages").its("response.statusCode").should("eq", 200);
        cy.wait("@savePartialProductOverview").then(({ request, response }) => {
          expect(request.body.ProductId).to.equal(productId);
          expect(response?.statusCode).to.equal(200);
        });
        cy.wait("@savePartialProductSpecs").then(({ request, response }) => {
          expect(request.body).to.be.an("array").with.length(1);
          expect(request.body[0]).to.include({
            ProductId: productId,
            Title: specTitle,
            Description: specDescription,
          });
          expect(response?.statusCode).to.equal(503);
        });

        cy.then(() => {
          const persistedProductId = productId;
          expect(persistedProductId, "captured created product ID").to.be.greaterThan(0);

          cy.get('[role="alert"]')
            .should("contain.text", `محصول با شناسه ${persistedProductId} ایجاد شد`)
            .and("contain.text", "اطلاعات آن کامل ذخیره نشد");
          cy.get('[data-testid="create-product-button"]').should("be.disabled");
          cy.get('[data-testid="product-name"]').should("have.value", productName);
          cy.get('[data-testid="product-slug"]').should("have.value", productSlug);
          cy.get('[data-testid="product-feature-0"]').should("have.value", featureText);
          cy.get('[data-testid="spec-title-0"]').should("have.value", specTitle);
          cy.get('[data-testid="spec-description-0"]').should("have.value", specDescription);

          cy.request<ProductBySlug>(`/api/products/getProductBySlug/${productSlug}`).then(
            ({ status, body }) => {
              expect(status).to.equal(200);
              expect(body).to.include({
                ProductId: persistedProductId,
                productSlug,
                Type: productName,
              });
              expect(body.img1).to.equal(`_products/${persistedProductId}/${productSlug}-mini.png`);
              expect(body.img2).to.equal(
                `_products/${persistedProductId}/${productSlug}-banner.png`
              );
            }
          );
          cy.request<ProductOverviewRead>(
            `/api/productOverview/getProductOverview/${persistedProductId}`
          ).then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.include({
              ProductId: persistedProductId,
              ProductName: productName,
              Property1: featureText,
            });
          });
          cy.request<ProductSpecRead[]>(`/api/specs/${persistedProductId}`).then(
            ({ status, body }) => {
              expect(status).to.equal(200);
              expect(body).to.deep.equal([]);
            }
          );

          attemptAnotherSubmit();
          cy.get("@createPartialProduct.all").should("have.length", 1);
          cy.get("@savePartialProductSpecs.all").should("have.length", 1);
          cy.get('[role="alert"]').should(
            "contain.text",
            `محصول با شناسه ${persistedProductId} ایجاد شد`
          );
        });
      }
    );
  });

  it("blocks duplicate submissions while creation is pending and after an ambiguous response", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    productSlug = `e2erecovery${suffix}`;
    productName = `محصول پاسخ نامشخص ${suffix}`;

    loginAsAdmin();
    createCategoryAndSubcategory(suffix).then(
      ({ categoryId: createdCategoryId, subcategoryId, categoryName }) => {
        cy.request({
          url: `/api/products/getProductBySlug/${productSlug}`,
          failOnStatusCode: false,
          retryOnNetworkFailure: false,
          retryOnStatusCodeFailure: false,
        })
          .its("status")
          .should("eq", 404);

        openWizard(createdCategoryId, subcategoryId, categoryName);
        cy.get('[aria-label="مرحله 7: پیش‌نمایش"]').click();

        let createRequestCount = 0;
        const createRequestAttempts: Array<{
          attempt: number;
          elapsedMs: number;
          slug?: string;
          type?: string;
        }> = [];
        const createRequestStart = Date.now();
        cy.intercept("POST", "/api/admin/products/createNewProduct", (request) => {
          const body = request.body as { Slug?: string; Type?: string };
          if (body.Slug !== productSlug || body.Type !== productName) {
            request.reply({
              statusCode: 409,
              body: { error: "Unexpected product creation payload in isolated recovery test" },
            });
            return;
          }

          const attempt = ++createRequestCount;
          createRequestAttempts.push({
            attempt,
            elapsedMs: Date.now() - createRequestStart,
            slug: body.Slug,
            type: body.Type,
          });
          if (attempt > 1) {
            request.reply({
              statusCode: 409,
              body: { error: "Unexpected repeated product creation attempt in recovery test" },
            });
            return;
          }

          request.continue((response) => {
            expect(
              response.statusCode,
              `real product create response before injected server failure for ${JSON.stringify(body)}: ${JSON.stringify(response.body)}`
            ).to.equal(201);
            productId = Number((response.body as ProductCreated).ProductId);
            expect(
              productId,
              "persisted product ID before the browser-facing 503"
            ).to.be.greaterThan(0);
            productCreatedByTest = true;
            response.setDelay(750);
            response.send({
              statusCode: 503,
              body: { error: "Injected response failure after the product was committed" },
            });
          });
        }).as("createResponseUnconfirmed");
        cy.intercept("POST", "/api/s3/upload").as("productUploadsAfterUnconfirmedCreate");
        cy.intercept("PATCH", "/api/admin/products/*/updateImages").as(
          "updateImagesAfterUnconfirmedCreate"
        );
        cy.intercept("POST", "/api/productOverview").as("featuresAfterUnconfirmedCreate");

        cy.get('[data-testid="create-product-button"]').click();
        attemptAnotherSubmit();
        cy.wait("@createResponseUnconfirmed").then(({ request, response }) => {
          expect(request.body).to.include({ Slug: productSlug, Type: productName });
          expect(response?.statusCode, "browser-facing post-commit failure").to.equal(503);
        });
        cy.then(() =>
          expect(
            createRequestCount,
            `product-create attempts: ${JSON.stringify(createRequestAttempts)}`
          ).to.equal(1)
        );
        cy.get("@createResponseUnconfirmed.all").should("have.length", 1);
        cy.get('[role="alert"]', { timeout: 30000 })
          .should("contain.text", "وضعیت ایجاد محصول مشخص نیست")
          .and("contain.text", "فهرست محصولات را بررسی کنید");
        cy.get('[data-testid="create-product-button"]').should("be.disabled");
        cy.get('[data-testid="product-name"]').should("have.value", productName);
        cy.get('[data-testid="product-slug"]').should("have.value", productSlug);

        cy.then(() => {
          expect(
            productId,
            "the real route persisted and returned its ID before the browser-facing 503"
          ).to.be.greaterThan(0);
        });
        cy.request<ProductBySlug>(`/api/products/getProductBySlug/${productSlug}`).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.include({ ProductId: productId, productSlug, Type: productName });
            expect(body.img1).to.equal("");
            expect(body.img2).to.equal("");
          }
        );

        attemptAnotherSubmit();
        cy.get("@createResponseUnconfirmed.all").should("have.length", 1);
        cy.get("@productUploadsAfterUnconfirmedCreate.all").should("have.length", 0);
        cy.get("@updateImagesAfterUnconfirmedCreate.all").should("have.length", 0);
        cy.get("@featuresAfterUnconfirmedCreate.all").should("have.length", 0);
        cy.get('[role="alert"]').should("contain.text", "وضعیت ایجاد محصول مشخص نیست");
      }
    );
  });

  it("blocks retry after the create commits but its HTTP response is dropped", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    productSlug = `e2enetworkdrop${suffix}`;
    productName = `محصول قطع اتصال ${suffix}`;
    let productCreateDropProxyUrl = "";

    cy.env(["productCreateDropProxyUrl"]).then((values) => {
      productCreateDropProxyUrl = values.productCreateDropProxyUrl;
      expect(productCreateDropProxyUrl).to.match(/^http:\/\/127\.0\.0\.1:\d+\/drop-after-commit$/);
    });
    loginAsAdmin();
    createCategoryAndSubcategory(suffix).then(
      ({ categoryId: createdCategoryId, subcategoryId, categoryName }) => {
        cy.request({
          url: `/api/products/getProductBySlug/${productSlug}`,
          failOnStatusCode: false,
          retryOnNetworkFailure: false,
          retryOnStatusCodeFailure: false,
        })
          .its("status")
          .should("eq", 404);

        openWizard(createdCategoryId, subcategoryId, categoryName);
        cy.get('[aria-label="مرحله 7: پیش‌نمایش"]').click();

        let createRequestCount = 0;
        cy.intercept("POST", "/api/admin/products/createNewProduct", (request) => {
          const body = request.body as { Slug?: string; Type?: string };
          if (body.Slug !== productSlug || body.Type !== productName) {
            request.reply({
              statusCode: 409,
              body: { error: "Unexpected product creation payload in network-drop test" },
            });
            return;
          }

          createRequestCount += 1;
          if (createRequestCount > 1) {
            request.reply({
              statusCode: 409,
              body: { error: "Unexpected repeat after browser network failure" },
            });
            return;
          }
          request.url = productCreateDropProxyUrl;
          request.continue();
        }).as("createNetworkFailure");
        cy.intercept("POST", "/api/s3/upload").as("uploadsAfterCreateNetworkFailure");
        cy.intercept("PATCH", "/api/admin/products/*/updateImages").as(
          "imagesAfterCreateNetworkFailure"
        );
        cy.intercept("POST", "/api/productOverview").as("overviewsAfterCreateNetworkFailure");

        cy.get('[data-testid="create-product-button"]').click();
        cy.wait("@createNetworkFailure").then(({ request, response, error }) => {
          expect(request.body).to.include({ Slug: productSlug, Type: productName });
          expect(response, "the browser must receive no HTTP response").to.equal(undefined);
          expect(error, "Cypress observed a dropped browser connection").not.to.equal(undefined);
        });

        cy.get('[role="alert"]', { timeout: 30000 })
          .should("contain.text", "وضعیت ایجاد محصول مشخص نیست")
          .and("contain.text", "فهرست محصولات را بررسی کنید");
        cy.get('[data-testid="create-product-button"]').should("be.disabled");
        cy.get('[data-testid="product-name"]').should("have.value", productName);
        cy.get('[data-testid="product-slug"]').should("have.value", productSlug);

        cy.request<ProductBySlug>({
          url: `/api/products/getProductBySlug/${productSlug}`,
          failOnStatusCode: false,
          retryOnNetworkFailure: false,
          retryOnStatusCodeFailure: false,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.productSlug).to.equal(productSlug);
          expect(body.Type).to.equal(productName);
          productId = body.ProductId;
          productCreatedByTest = true;
        });

        attemptAnotherSubmit();
        cy.get("@createNetworkFailure.all").should("have.length", 1);
        cy.then(() => expect(createRequestCount).to.equal(1));
        cy.get("@uploadsAfterCreateNetworkFailure.all").should("have.length", 0);
        cy.get("@imagesAfterCreateNetworkFailure.all").should("have.length", 0);
        cy.get("@overviewsAfterCreateNetworkFailure.all").should("have.length", 0);
      }
    );
  });
});
