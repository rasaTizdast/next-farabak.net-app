import type { Interception } from "cypress/types/net-stubbing";

export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type OverviewDetailCreated = { savedDetails: Array<{ ProductOverviewDetailsId: number }> };
type ProductCreated = { ProductId: number };

const pixelPngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJk0AAAAASUVORK5CYII=";

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.intercept("POST", "/api/auth/login").as("catalogConfigurationAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@catalogConfigurationAdminLogin", { log: false })
      .its("response.statusCode")
      .should("eq", 200);
  });
}

describe("admin catalog configuration", () => {
  let categoryId = 0;
  let overviewDetailId = 0;
  let productId = 0;
  let createdProductIds: number[] = [];
  let createdGradeIds: number[] = [];
  let productImageFolderCreated = false;

  beforeEach(() => {
    categoryId = 0;
    overviewDetailId = 0;
    productId = 0;
    createdProductIds = [];
    createdGradeIds = [];
    productImageFolderCreated = false;
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    createdGradeIds.forEach((gradeId) => {
      cy.request({
        method: "DELETE",
        url: `/api/products/grades/grade/${gradeId}`,
        failOnStatusCode: false,
      }).then(({ status }) => {
        expect([200, 404], "cleanup of the exact test-created product grade").to.include(status);
      });
    });
    if (productId > 0) {
      if (productImageFolderCreated) {
        cy.request({
          method: "DELETE",
          url: "/api/s3/delete",
          body: { type: "productImages", productId },
          failOnStatusCode: false,
        }).then(({ status }) => {
          expect([200, 404], "cleanup of the test product's image folder").to.include(status);
        });
      }
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${productId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
    createdProductIds.forEach((createdProductId) => {
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${createdProductId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    });
    if (overviewDetailId > 0) {
      cy.request({
        method: "DELETE",
        url: `/api/productOverviewDetails/delete/${overviewDetailId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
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

  it("overview detail usage warning can be cancelled without changing the product", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2eusage${suffix}`;
    const subcategorySlug = `e2eusagesub${suffix}`;
    const productSlug = `e2eusageproduct${suffix}`;
    const categoryName = `دسته استفاده آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته استفاده آزمایشی ${suffix}`;
    const productName = `محصول استفاده آزمایشی ${suffix}`;
    const overviewTitle = `جزئیات مشترک آزمایشی ${suffix}`;
    const overviewDescription = `توضیحات مشترک آزمایشی ${suffix}`;
    let subcategoryId = 0;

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
          seoKeywords: [`usage${suffix}`],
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
            seoKeywords: [`usage-sub${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
    });

    cy.request<OverviewDetailCreated>({
      method: "POST",
      url: "/api/productOverviewDetails/create",
      body: {
        overviewDetails: [
          {
            title: overviewTitle,
            description: overviewDescription,
            image: {
              base64: pixelPngBase64,
              contentType: "image/png",
              fileName: `e2e-usage-${suffix}`,
            },
          },
        ],
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      overviewDetailId = body.savedDetails[0]?.ProductOverviewDetailsId ?? 0;
      expect(overviewDetailId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request<ProductCreated>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: productName,
          Slug: productSlug,
          Description: `usage${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: productName,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/productOverviewDetails",
        body: [
          {
            ProductOverviewDetailsId: overviewDetailId,
            ProductId: productId,
            ProductName: productName,
          },
        ],
      })
    )
      .its("status")
      .should("eq", 200);

    cy.then(() => cy.request(`/api/productOverviewDetails/checkUsage/${overviewDetailId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.deep.equal({ isInUse: true, productsCount: 1 });
      }
    );

    cy.intercept("GET", "/api/productOverviewDetails/checkUsage/*").as("checkOverviewDetailUsage");
    cy.intercept("DELETE", "/api/productOverviewDetails/delete/*").as("deleteOverviewDetail");
    cy.intercept("GET", "/api/productOverviewDetails/getAll").as("loadOverviewDetailsForEdit");
    cy.intercept("GET", "/api/productOverviewDetails/getProductOverviewDetails/*").as(
      "loadProductOverviewDetailsForEdit"
    );
    cy.intercept("GET", "**/api/**").as("adminApiRead");
    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').scrollIntoView().should("be.visible");
    cy.wait("@loadOverviewDetailsForEdit").its("response.statusCode").should("eq", 200);
    cy.wait("@loadProductOverviewDetailsForEdit").then(({ request, response }) => {
      expect(request.url).to.contain(
        `/api/productOverviewDetails/getProductOverviewDetails/${productId}`
      );
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.have.length(1);
      expect(response?.body[0]).to.include({
        ProductOverviewDetailsId: overviewDetailId,
        Title: overviewTitle,
        Description: overviewDescription,
        ProductName: productName,
      });
    });
    cy.get<Interception[]>("@adminApiRead.all").then((requests) => {
      const requestUrls = requests.map(({ request }) => request.url);
      expect(
        requestUrls.some((url) =>
          url.includes(`/api/productOverviewDetails/getProductOverviewDetails/${productId}`)
        ),
        requestUrls.join("\n")
      ).to.equal(true);
    });
    cy.contains('[role="dialog"] h4', overviewTitle, { timeout: 15000 })
      .scrollIntoView()
      .should("be.visible")
      .parent()
      .contains("button", "حذف")
      .click();

    cy.wait("@checkOverviewDetailUsage").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/productOverviewDetails/checkUsage/${overviewDetailId}`);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.deep.equal({ isInUse: true, productsCount: 1 });
    });
    cy.contains("این توضیحات در 1 محصول استفاده شده است").should("be.visible");
    cy.get('[role="dialog"]').last().contains("button", "انصراف").click();
    cy.get('[role="dialog"] p').should(
      "not.contain.text",
      "این توضیحات در 1 محصول استفاده شده است"
    );
    cy.get("@deleteOverviewDetail.all").should("have.length", 0);

    cy.then(() =>
      cy.request(`/api/productOverviewDetails/getProductOverviewDetails/${productId}`)
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({
        ProductOverviewDetailsId: overviewDetailId,
        Title: overviewTitle,
        Description: overviewDescription,
        ProductName: productName,
      });
    });
    cy.get('[role="dialog"]').contains("button", "لغو").click();
    cy.get('[role="dialog"]').should("not.exist");
  });

  it("confirmed deletion removes only the test detail and its product association", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2edelete${suffix}`;
    const subcategorySlug = `e2edeletesub${suffix}`;
    const productSlug = `e2edeleteproduct${suffix}`;
    const categoryName = `دسته حذف آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته حذف آزمایشی ${suffix}`;
    const productName = `محصول حذف آزمایشی ${suffix}`;
    const overviewTitle = `جزئیات قابل حذف آزمایشی ${suffix}`;
    const overviewDescription = `توضیحات قابل حذف آزمایشی ${suffix}`;
    let subcategoryId = 0;
    let deletedOverviewDetailId = 0;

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
          seoKeywords: [`delete${suffix}`],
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
            seoKeywords: [`delete-sub${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
    });

    cy.request<OverviewDetailCreated>({
      method: "POST",
      url: "/api/productOverviewDetails/create",
      body: {
        overviewDetails: [
          {
            title: overviewTitle,
            description: overviewDescription,
            image: {
              base64: pixelPngBase64,
              contentType: "image/png",
              fileName: `e2e-delete-${suffix}`,
            },
          },
        ],
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      overviewDetailId = body.savedDetails[0]?.ProductOverviewDetailsId ?? 0;
      expect(overviewDetailId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request<ProductCreated>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: productName,
          Slug: productSlug,
          Description: `delete${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: productName,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/productOverviewDetails",
        body: [
          {
            ProductOverviewDetailsId: overviewDetailId,
            ProductId: productId,
            ProductName: productName,
          },
        ],
      })
    )
      .its("status")
      .should("eq", 200);

    cy.intercept("GET", "/api/productOverviewDetails/checkUsage/*").as(
      "checkOverviewDetailUsageBeforeDelete"
    );
    cy.intercept("DELETE", "/api/productOverviewDetails/delete/*").as(
      "confirmOverviewDetailDelete"
    );
    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').scrollIntoView().should("be.visible");
    cy.contains('[role="dialog"] h4', overviewTitle)
      .scrollIntoView()
      .should("be.visible")
      .parent()
      .contains("button", "حذف")
      .click();

    cy.wait("@checkOverviewDetailUsageBeforeDelete").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/productOverviewDetails/checkUsage/${overviewDetailId}`);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.deep.equal({ isInUse: true, productsCount: 1 });
    });
    cy.contains("هشدار: این توضیحات در 1 محصول استفاده شده است").should("be.visible");
    cy.contains("h2", "حذف توضیحات محصول").parent().contains("button", "حذف").click();

    cy.wait("@confirmOverviewDetailDelete").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/productOverviewDetails/delete/${overviewDetailId}`);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.deep.equal({ success: true });
      deletedOverviewDetailId = overviewDetailId;
      overviewDetailId = 0;
    });

    cy.then(() => cy.request({ url: "/api/productOverviewDetails/getAll" })).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.be.an("array");
        expect(
          body.some(
            (detail: { ProductOverviewDetailsId: number }) =>
              detail.ProductOverviewDetailsId === deletedOverviewDetailId
          )
        ).to.equal(false);
      }
    );
    cy.then(() =>
      cy.request(`/api/productOverviewDetails/checkUsage/${deletedOverviewDetailId}`)
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.deep.equal({ isInUse: false, productsCount: 0 });
    });
    cy.then(() =>
      cy.request({
        url: `/api/productOverviewDetails/getProductOverviewDetails/${productId}`,
        failOnStatusCode: false,
      })
    ).then(({ status }) => {
      expect(status).to.equal(404);
    });
    cy.then(() => cy.request(`/api/products/getProductBySlug/${productSlug}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({ ProductId: productId, Type: productName, productSlug });
      }
    );
  });

  it("product edits persist overview-detail selection changes", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2eselect${suffix}`;
    const subcategorySlug = `e2eselectsub${suffix}`;
    const productSlug = `e2eselectproduct${suffix}`;
    const categoryName = `دسته انتخاب آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته انتخاب آزمایشی ${suffix}`;
    const productName = `محصول انتخاب آزمایشی ${suffix}`;
    const overviewTitle = `جزئیات انتخاب آزمایشی ${suffix}`;
    const overviewDescription = `شرح انتخاب آزمایشی ${suffix}`;
    let subcategoryId = 0;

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
          seoKeywords: [`select${suffix}`],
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
            seoKeywords: [`select-sub${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
    });

    cy.request<OverviewDetailCreated>({
      method: "POST",
      url: "/api/productOverviewDetails/create",
      body: {
        overviewDetails: [
          {
            title: overviewTitle,
            description: overviewDescription,
            image: {
              base64: pixelPngBase64,
              contentType: "image/png",
              fileName: `e2e-select-${suffix}`,
            },
          },
        ],
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      overviewDetailId = body.savedDetails[0]?.ProductOverviewDetailsId ?? 0;
      expect(overviewDetailId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request<ProductCreated>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: productName,
          Slug: productSlug,
          Description: `select${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: productName,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request({
        url: `/api/productOverviewDetails/getProductOverviewDetails/${productId}`,
        failOnStatusCode: false,
      })
    ).then(({ status }) => {
      expect(status).to.equal(404);
    });

    cy.intercept("PUT", "/api/productOverviewDetails/update").as("updateProductOverviewDetails");
    cy.intercept("GET", "/api/productOverviewDetails/getAll").as("loadAllOverviewDetails");
    cy.intercept("GET", "**/api/productOverviewDetails/getProductOverviewDetails/*").as(
      "loadProductOverviewDetails"
    );
    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.wait("@loadAllOverviewDetails").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      const detail = response?.body.find(
        (item: { Title?: string }) => item.Title === overviewTitle
      );
      expect(detail, JSON.stringify(response?.body)).to.not.equal(undefined);
      expect(Number(detail.ProductOverviewDetailsId)).to.equal(overviewDetailId);
    });
    cy.wait("@loadAllOverviewDetails").its("response.statusCode").should("eq", 200);
    cy.wait("@loadProductOverviewDetails").then(({ request, response }) => {
      expect(request.url).to.contain(
        `/api/productOverviewDetails/getProductOverviewDetails/${productId}`
      );
      expect(response?.statusCode).to.equal(404);
    });
    cy.wait("@loadProductOverviewDetails").then(({ request, response }) => {
      expect(request.url).to.contain(
        `/api/productOverviewDetails/getProductOverviewDetails/${productId}`
      );
      expect(response?.statusCode).to.equal(404);
    });
    cy.get("@loadAllOverviewDetails.all").should("have.length", 2);
    cy.get("@loadProductOverviewDetails.all").should("have.length", 2);
    cy.contains('[role="dialog"] h4', overviewTitle)
      .scrollIntoView()
      .should("be.visible")
      .parent()
      .find("button")
      .last()
      .should("have.text", "انتخاب")
      .click();
    cy.contains('[role="dialog"] h4', overviewTitle)
      .scrollIntoView()
      .parent()
      .find("button")
      .last()
      .should("have.text", "انتخاب شده");
    cy.get('[role="dialog"] button[type="submit"]').should("be.enabled").click();

    cy.wait("@updateProductOverviewDetails").then(({ request, response }) => {
      expect(request.url).to.contain("/api/productOverviewDetails/update");
      expect(request.body).to.include({ productId, ProductName: productName });
      expect(
        request.body.selectedDetails.map(
          (detail: { ProductOverviewDetailsId: number }) => detail.ProductOverviewDetailsId
        )
      ).to.include(overviewDetailId);
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.then(() =>
      cy.request(`/api/productOverviewDetails/getProductOverviewDetails/${productId}`)
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({
        ProductOverviewDetailsId: overviewDetailId,
        Title: overviewTitle,
        Description: overviewDescription,
        ProductName: productName,
      });
    });

    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.contains('[role="dialog"] h4', overviewTitle)
      .scrollIntoView()
      .should("be.visible")
      .parent()
      .contains("button", "انتخاب شده")
      .click();
    cy.contains('[role="dialog"] h4', overviewTitle)
      .scrollIntoView()
      .parent()
      .contains("button", "انتخاب")
      .should("be.visible");
    cy.get('[role="dialog"] button[type="submit"]').should("be.enabled").click();

    cy.wait("@updateProductOverviewDetails").then(({ request, response }) => {
      expect(request.body).to.include({ productId, ProductName: productName });
      expect(request.body.selectedDetails).to.deep.equal([]);
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.then(() =>
      cy.request({
        url: `/api/productOverviewDetails/getProductOverviewDetails/${productId}`,
        failOnStatusCode: false,
      })
    ).then(({ status }) => {
      expect(status).to.equal(404);
    });
    cy.then(() => cy.request(`/api/productOverviewDetails/getAll`)).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(
        body.some(
          (detail: { ProductOverviewDetailsId: number }) =>
            detail.ProductOverviewDetailsId === overviewDetailId
        )
      ).to.equal(true);
    });
    cy.then(() => cy.request(`/api/products/getProductBySlug/${productSlug}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({ ProductId: productId, Type: productName, productSlug });
      }
    );
  });

  it("product edit retains a failed overview-detail selection for retry", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2eretry${suffix}`;
    const subcategorySlug = `e2eretrysub${suffix}`;
    const productSlug = `e2eretryproduct${suffix}`;
    const categoryName = `دسته تلاش دوباره ${suffix}`;
    const subcategoryName = `زیردسته تلاش دوباره ${suffix}`;
    const productName = `محصول تلاش دوباره ${suffix}`;
    const overviewTitle = `جزئیات تلاش دوباره ${suffix}`;
    const overviewDescription = `شرح تلاش دوباره ${suffix}`;
    let subcategoryId = 0;
    let updateAttempt = 0;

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
          seoKeywords: [`retry${suffix}`],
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
            seoKeywords: [`retry-sub${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
    });

    cy.request<OverviewDetailCreated>({
      method: "POST",
      url: "/api/productOverviewDetails/create",
      body: {
        overviewDetails: [
          {
            title: overviewTitle,
            description: overviewDescription,
            image: {
              base64: pixelPngBase64,
              contentType: "image/png",
              fileName: `e2e-retry-${suffix}`,
            },
          },
        ],
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      overviewDetailId = body.savedDetails[0]?.ProductOverviewDetailsId ?? 0;
      expect(overviewDetailId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request<ProductCreated>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: productName,
          Slug: productSlug,
          Description: `retry${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: productName,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.intercept("GET", "/api/productOverviewDetails/getAll").as("retryAllOverviewDetails");
    cy.intercept("GET", "**/api/productOverviewDetails/getProductOverviewDetails/*").as(
      "retryProductOverviewDetailsRead"
    );
    cy.intercept("PUT", "/api/productOverviewDetails/update", (request) => {
      updateAttempt += 1;
      if (updateAttempt === 1) {
        request.reply({ statusCode: 500, body: { error: "Injected test-only failure" } });
      } else {
        request.continue();
      }
    }).as("retryProductOverviewDetails");
    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').scrollIntoView().should("be.visible");
    cy.wait("@retryAllOverviewDetails").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      const detail = response?.body.find(
        (item: { Title?: string }) => item.Title === overviewTitle
      );
      expect(detail, JSON.stringify(response?.body)).to.not.equal(undefined);
      expect(
        Number(detail.ProductOverviewDetailsId),
        `Fetched ${JSON.stringify(detail)}; created ID was ${overviewDetailId}`
      ).to.equal(overviewDetailId);
    });
    cy.wait("@retryAllOverviewDetails").its("response.statusCode").should("eq", 200);
    cy.wait("@retryProductOverviewDetailsRead").then(({ request, response }) => {
      expect(request.url).to.contain(
        `/api/productOverviewDetails/getProductOverviewDetails/${productId}`
      );
      expect(response?.statusCode).to.equal(404);
    });
    cy.wait("@retryProductOverviewDetailsRead").then(({ request, response }) => {
      expect(request.url).to.contain(
        `/api/productOverviewDetails/getProductOverviewDetails/${productId}`
      );
      expect(response?.statusCode).to.equal(404);
    });
    cy.get("@retryAllOverviewDetails.all").should("have.length", 2);
    cy.get("@retryProductOverviewDetailsRead.all").should("have.length", 2);
    cy.contains('[role="dialog"] h4', overviewTitle)
      .scrollIntoView()
      .should("be.visible")
      .parent()
      .find("button")
      .last()
      .should("have.text", "انتخاب")
      .click();
    cy.contains('[role="dialog"] h4', overviewTitle)
      .scrollIntoView()
      .parent()
      .find("button")
      .last()
      .should("have.text", "انتخاب شده");
    cy.get('[role="dialog"] button[type="submit"]').should("be.enabled").click();

    cy.wait("@retryProductOverviewDetails").then(({ request, response }) => {
      expect(request.body).to.include({ productId, ProductName: productName });
      expect(
        request.body.selectedDetails.map(
          (detail: { ProductOverviewDetailsId: number }) => detail.ProductOverviewDetailsId
        )
      ).to.include(overviewDetailId);
      expect(response?.statusCode).to.equal(500);
    });
    cy.get('[role="dialog"] #edit-product-title').scrollIntoView().should("be.visible");
    cy.contains('[role="dialog"] h4', overviewTitle)
      .scrollIntoView()
      .parent()
      .find("button")
      .last()
      .invoke("text")
      .then((selectionLabel) => {
        expect(selectionLabel.trim()).to.equal("انتخاب شده");
      });
    cy.then(() =>
      cy.request({
        url: `/api/productOverviewDetails/getProductOverviewDetails/${productId}`,
        failOnStatusCode: false,
      })
    ).then(({ status }) => {
      expect(status).to.equal(404);
    });

    cy.get('[role="dialog"] button[type="submit"]').should("be.enabled").click();
    cy.wait("@retryProductOverviewDetails").then(({ request, response }) => {
      expect(request.body).to.include({ productId, ProductName: productName });
      expect(
        request.body.selectedDetails.map(
          (detail: { ProductOverviewDetailsId: number }) => detail.ProductOverviewDetailsId
        )
      ).to.include(overviewDetailId);
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.then(() =>
      cy.request(`/api/productOverviewDetails/getProductOverviewDetails/${productId}`)
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({
        ProductOverviewDetailsId: overviewDetailId,
        Title: overviewTitle,
        Description: overviewDescription,
        ProductName: productName,
      });
    });
    cy.then(() => cy.request(`/api/products/getProductBySlug/${productSlug}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({ ProductId: productId, Type: productName, productSlug });
      }
    );
  });

  it("product edit discloses a partial save and retries a failed image upload", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2eimage-retry${suffix}`;
    const subcategorySlug = `e2eimage-retrysub${suffix}`;
    const productSlug = `e2eimage-retryproduct${suffix}`;
    const categoryName = `دسته تصویر آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته تصویر آزمایشی ${suffix}`;
    const productName = `محصول تصویر آزمایشی ${suffix}`;
    const updatedProductName = `محصول تصویر ذخیره‌شده ${suffix}`;
    const updatedDescription = `شرح تصویر ذخیره‌شده ${suffix}`;
    let subcategoryId = 0;
    let failFirstUpload = true;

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
          seoKeywords: [`image${suffix}`],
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
            seoKeywords: [`image-sub${suffix}`],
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
          Description: `image${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: productName,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.intercept("PATCH", "/api/admin/products/**").as("saveEditedProduct");
    cy.intercept("POST", "/api/s3/upload", (request) => {
      if (request.body.folderName === productSlug && failFirstUpload) {
        failFirstUpload = false;
        request.reply({
          statusCode: 503,
          body: { error: "Injected test-only image upload failure" },
        });
        return;
      }
      request.continue();
    }).as("requestEditedProductImageUpload");

    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] button[type="submit"]', { timeout: 15000 }).should("be.enabled");
    cy.get('[role="dialog"] input[name="Type"]').clear().type(updatedProductName);
    cy.get('[role="dialog"] input[name="Name"]').clear().type(updatedDescription);
    cy.get('[role="dialog"] input[type="file"]')
      .first()
      .selectFile(
        {
          contents: Cypress.Buffer.from(pixelPngBase64, "base64"),
          fileName: `failed-mini-${suffix}.png`,
          mimeType: "image/png",
        },
        { force: true }
      );
    cy.get('[role="dialog"] button[type="submit"]').click();

    cy.wait("@saveEditedProduct").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/admin/products/${productId}`);
      expect(request.url).not.to.contain("updateImages");
      expect(request.body).to.include({ Type: updatedProductName, Name: updatedDescription });
      expect(response?.statusCode).to.equal(200);
    });
    cy.wait("@requestEditedProductImageUpload").then(({ request, response }) => {
      expect(request.body).to.include({ type: "productImage", folderName: productSlug, productId });
      expect(response?.statusCode).to.equal(503);
    });
    cy.get("body").should("contain.text", "ممکن است بخشی از تغییرات قبلاً ذخیره شده باشد");
    cy.get('[role="dialog"] input[name="Type"]').should("have.value", updatedProductName);
    cy.get('[role="dialog"] input[name="Name"]').should("have.value", updatedDescription);
    cy.get('[role="dialog"] button[type="submit"]').should("be.enabled");
    cy.get("@saveEditedProduct.all").should("have.length", 1);

    cy.request(`/api/products/getProductBySlug/${productSlug}`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include({
        ProductId: productId,
        Type: updatedProductName,
        Name: updatedDescription,
        img1: "",
        img2: "",
      });
    });

    cy.get('[role="dialog"] button[type="submit"]').click();
    cy.wait("@saveEditedProduct").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/admin/products/${productId}`);
      expect(request.url).not.to.contain("updateImages");
      expect(request.body).to.include({ Type: updatedProductName, Name: updatedDescription });
      expect(response?.statusCode).to.equal(200);
    });
    cy.wait("@requestEditedProductImageUpload").then(({ request, response }) => {
      expect(request.body).to.include({
        type: "productImage",
        folderName: productSlug,
        productId,
        imageType: "mini",
      });
      expect(response?.statusCode).to.equal(200);
      expect(response?.body.key).to.equal(`_products/${productId}/${productSlug}-mini.png`);
      productImageFolderCreated = true;
    });
    cy.wait("@saveEditedProduct").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/admin/products/${productId}/updateImages`);
      expect(request.body).to.deep.equal({
        img1: `_products/${productId}/${productSlug}-mini.png`,
      });
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.request(`/api/products/getProductBySlug/${productSlug}`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include({
        ProductId: productId,
        Type: updatedProductName,
        Name: updatedDescription,
        img1: `_products/${productId}/${productSlug}-mini.png`,
        img2: "",
      });
    });
  });

  it("product edit discloses earlier saves and retries a failed FAQ update", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2efaq-retry${suffix}`;
    const subcategorySlug = `e2efaq-retrysub${suffix}`;
    const productSlug = `e2efaq-retryproduct${suffix}`;
    const categoryName = `دسته سوال آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته سوال آزمایشی ${suffix}`;
    const productName = `محصول سوال آزمایشی ${suffix}`;
    const updatedProductName = `محصول سوال ذخیره‌شده ${suffix}`;
    const updatedDescription = `شرح سوال ذخیره‌شده ${suffix}`;
    const initialQuestion = `سوال اولیه ${suffix}`;
    const initialAnswer = `پاسخ اولیه ${suffix}`;
    const updatedQuestion = `سوال ویرایش‌شده ${suffix}`;
    const updatedAnswer = `پاسخ ویرایش‌شده ${suffix}`;
    let subcategoryId = 0;
    let failFirstFaqUpdate = true;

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
          seoKeywords: [`faq${suffix}`],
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
            seoKeywords: [`faq-sub${suffix}`],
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
          Description: `faq${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: productName,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/faqs",
        body: [
          {
            Title: initialQuestion,
            Description: initialAnswer,
            ProductId: productId,
            Available: true,
          },
        ],
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.createdRecords).to.equal(1);
    });
    cy.then(() => cy.request(`/api/faqs/product/${productId}`)).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({ Title: initialQuestion, Description: initialAnswer });
    });

    cy.intercept("PATCH", "/api/admin/products/**").as("saveProductBeforeFaq");
    cy.intercept("PUT", "/api/productOverviewDetails/update").as("saveProductDetailsBeforeFaq");
    cy.intercept("PUT", "/api/faqs/product/*", (request) => {
      if (request.url.endsWith(`/api/faqs/product/${productId}`) && failFirstFaqUpdate) {
        failFirstFaqUpdate = false;
        request.reply({
          statusCode: 503,
          body: { error: "Injected test-only FAQ update failure" },
        });
        return;
      }
      request.continue();
    }).as("saveProductFaqs");

    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] button[type="submit"]', { timeout: 15000 }).should("be.enabled");
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').should("have.value", initialQuestion);
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]').should("have.value", initialAnswer);
    cy.get('[role="dialog"] input[name="Type"]').clear();
    cy.get('[role="dialog"] input[name="Type"]').type(updatedProductName);
    cy.get('[role="dialog"] input[name="Name"]').clear();
    cy.get('[role="dialog"] input[name="Name"]').type(updatedDescription);
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').clear();
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').type(updatedQuestion);
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]').clear();
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]').type(updatedAnswer);
    cy.get('[role="dialog"] button[type="submit"]').click();

    cy.wait("@saveProductBeforeFaq").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/admin/products/${productId}`);
      expect(request.body).to.include({ Type: updatedProductName, Name: updatedDescription });
      expect(response?.statusCode).to.equal(200);
    });
    cy.wait("@saveProductDetailsBeforeFaq").then(({ request, response }) => {
      expect(request.body).to.include({ productId, ProductName: updatedProductName });
      expect(request.body.selectedDetails).to.deep.equal([]);
      expect(response?.statusCode).to.equal(200);
    });
    cy.wait("@saveProductFaqs").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/faqs/product/${productId}`);
      expect(request.body).to.deep.equal([{ question: updatedQuestion, answer: updatedAnswer }]);
      expect(response?.statusCode).to.equal(503);
      expect(response?.body).to.deep.equal({ error: "Injected test-only FAQ update failure" });
    });
    cy.get("@saveProductFaqs.all").should("have.length", 1);
    cy.get("body").should("contain.text", "ممکن است بخشی از تغییرات قبلاً ذخیره شده باشد");
    cy.get('[role="dialog"] input[name="Type"]').should("have.value", updatedProductName);
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').should("have.value", updatedQuestion);
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]').should("have.value", updatedAnswer);
    cy.get('[role="dialog"] button[type="submit"]').should("be.enabled");

    cy.request(`/api/products/getProductBySlug/${productSlug}`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include({
        ProductId: productId,
        Type: updatedProductName,
        Name: updatedDescription,
      });
    });
    cy.then(() => cy.request(`/api/faqs/product/${productId}`)).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({ Title: initialQuestion, Description: initialAnswer });
    });

    cy.get('[role="dialog"] button[type="submit"]').click();
    cy.wait("@saveProductBeforeFaq").its("response.statusCode").should("eq", 200);
    cy.wait("@saveProductDetailsBeforeFaq").its("response.statusCode").should("eq", 200);
    cy.wait("@saveProductFaqs").then(({ request, response }) => {
      expect(request.body).to.deep.equal([{ question: updatedQuestion, answer: updatedAnswer }]);
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.request(`/api/products/getProductBySlug/${productSlug}`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include({
        ProductId: productId,
        Type: updatedProductName,
        Name: updatedDescription,
      });
    });
    cy.then(() => cy.request(`/api/faqs/product/${productId}`)).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({ Title: updatedQuestion, Description: updatedAnswer });
    });
  });

  it("cancel discards an unsaved product and FAQ draft", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ecancel${suffix}`;
    const subcategorySlug = `e2ecancelsub${suffix}`;
    const productSlug = `e2ecancelproduct${suffix}`;
    const categoryName = `دسته لغو آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته لغو آزمایشی ${suffix}`;
    const productName = `محصول لغو آزمایشی ${suffix}`;
    const initialDescription = `شرح اولیه ${suffix}`;
    const initialQuestion = `سوال پیش از لغو ${suffix}`;
    const initialAnswer = `پاسخ پیش از لغو ${suffix}`;
    const draftProductName = `محصول ذخیره‌نشده ${suffix}`;
    const draftDescription = `شرح ذخیره‌نشده ${suffix}`;
    const draftQuestion = `سوال ذخیره‌نشده ${suffix}`;
    const draftAnswer = `پاسخ ذخیره‌نشده ${suffix}`;
    let subcategoryId = 0;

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
          seoKeywords: [`cancel${suffix}`],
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
            seoKeywords: [`cancel-sub${suffix}`],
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
          Description: `cancel${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: initialDescription,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/faqs",
        body: [
          {
            Title: initialQuestion,
            Description: initialAnswer,
            ProductId: productId,
            Available: true,
          },
        ],
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.createdRecords).to.equal(1);
    });

    cy.intercept("PATCH", "/api/admin/products/**").as("cancelProductPatch");
    cy.intercept("PUT", "/api/productOverviewDetails/update").as("cancelProductDetails");
    cy.intercept("PUT", "/api/faqs/product/*").as("cancelProductFaqs");
    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] button[type="submit"]', { timeout: 15000 }).should("be.enabled");
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').should("have.value", initialQuestion);
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]').should("have.value", initialAnswer);

    cy.get('[role="dialog"] input[name="Type"]').clear();
    cy.get('[role="dialog"] input[name="Type"]').type(draftProductName);
    cy.get('[role="dialog"] input[name="Name"]').clear();
    cy.get('[role="dialog"] input[name="Name"]').type(draftDescription);
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').clear();
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').type(draftQuestion);
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]').clear();
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]').type(draftAnswer);
    cy.get('[role="dialog"] form button[type="button"]').last().should("be.enabled").click();
    cy.get('[role="dialog"] #edit-product-title').should("not.exist");
    cy.get("@cancelProductPatch.all").should("have.length", 0);
    cy.get("@cancelProductDetails.all").should("have.length", 0);
    cy.get("@cancelProductFaqs.all").should("have.length", 0);

    cy.then(() => cy.request(`/api/products/getProductBySlug/${productSlug}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: productId,
          Type: productName,
          Name: initialDescription,
        });
      }
    );
    cy.then(() => cy.request(`/api/faqs/product/${productId}`)).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({ Title: initialQuestion, Description: initialAnswer });
    });

    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] input[name="Type"]').should("have.value", productName);
    cy.get('[role="dialog"] input[name="Name"]').should("have.value", initialDescription);
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').should("have.value", initialQuestion);
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]').should("have.value", initialAnswer);
    cy.get('[role="dialog"] form button[type="button"]').last().should("be.enabled").click();
  });

  it("slow product save keeps the editor open and blocks dismissal", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2eslow${suffix}`;
    const subcategorySlug = `e2eslowsub${suffix}`;
    const productSlug = `e2eslowproduct${suffix}`;
    const categoryName = `دسته ذخیره کند ${suffix}`;
    const subcategoryName = `زیردسته ذخیره کند ${suffix}`;
    const productName = `محصول ذخیره کند ${suffix}`;
    const updatedProductName = `محصول ذخیره‌شده ${suffix}`;
    const description = `شرح ذخیره کند ${suffix}`;
    let subcategoryId = 0;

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
          seoKeywords: [`slow${suffix}`],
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
            seoKeywords: [`slow-sub${suffix}`],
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
          Description: `slow${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: description,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.intercept("PATCH", "/api/admin/products/**", (request) => {
      if (request.url.endsWith(`/api/admin/products/${productId}`)) {
        request.continue((response) => {
          response.setDelay(3000);
        });
      } else {
        request.continue();
      }
    }).as("slowProductSave");
    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] button[type="submit"]', { timeout: 15000 }).should("be.enabled");
    cy.get('[role="dialog"] input[name="Type"]').clear();
    cy.get('[role="dialog"] input[name="Type"]').type(updatedProductName);
    cy.get('[role="dialog"] button[type="submit"]').click();

    cy.get('[role="dialog"] button[type="submit"]')
      .should("be.disabled")
      .and("contain.text", "در حال ذخیره");
    cy.get('[role="dialog"] form button[type="button"]').last().should("be.disabled");
    cy.get('[role="dialog"] input[name="Type"]').type("{esc}");
    cy.get('[role="dialog"] #edit-product-title').should("exist");
    cy.get("@slowProductSave.all").should("have.length", 1);

    cy.wait("@slowProductSave").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/admin/products/${productId}`);
      expect(request.body).to.include({ Type: updatedProductName });
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"] #edit-product-title').should("not.exist");
    cy.get("@slowProductSave.all").should("have.length", 1);

    cy.then(() => cy.request(`/api/products/getProductBySlug/${productSlug}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: productId,
          Type: updatedProductName,
          Name: description,
        });
      }
    );
  });

  it("product amount limits persist, validate ordering, and clear", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2elimit${suffix}`;
    const subcategorySlug = `e2elimitsub${suffix}`;
    const productSlug = `e2elimitproduct${suffix}`;
    const categoryName = `دسته محدودیت آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته محدودیت آزمایشی ${suffix}`;
    const productName = `محصول محدودیت آزمایشی ${suffix}`;
    const description = `شرح محدودیت ${suffix}`;
    let subcategoryId = 0;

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
          seoKeywords: [`limit${suffix}`],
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
            seoKeywords: [`limit-sub${suffix}`],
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
          Description: `limit${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: description,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.intercept("PATCH", "/api/admin/products/*/amount-limits").as("saveAmountLimits");
    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.contains("tr", productName).find('[aria-label="محدودیت مقدار محصول"]').click();
    cy.get('[role="dialog"] #amount-limits-title').should("be.visible");
    cy.get('[role="dialog"] #min-amount').clear().type("2.5");
    cy.get('[role="dialog"] #max-amount').clear().type("12.75");
    cy.get('[role="dialog"] form button[type="submit"]').click();

    cy.wait("@saveAmountLimits").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/admin/products/${productId}/amount-limits`);
      expect(request.body).to.deep.equal({ minimum_amount: 2.5, maximum_amount: 12.75 });
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"] #amount-limits-title').should("not.exist");
    cy.then(() => cy.request(`/api/products/getProductBySlug/${productSlug}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: productId,
          Minimum_Amount: 2.5,
          Maximum_Amount: 12.75,
        });
      }
    );

    cy.contains("tr", productName).find('[aria-label="محدودیت مقدار محصول"]').click();
    cy.get('[role="dialog"] #min-amount').should("have.value", "2.5");
    cy.get('[role="dialog"] #max-amount').should("have.value", "12.75");
    cy.get('[role="dialog"] #min-amount').clear().type("13");
    cy.get('[role="dialog"] form button[type="submit"]').click();
    cy.get("body").should("contain.text", "حداقل مقدار نمی‌تواند بیشتر از حداکثر باشد");
    cy.get("@saveAmountLimits.all").should("have.length", 1);

    cy.get('[role="dialog"] button[type="button"]').contains("پاک کردن").click();
    cy.get('[role="dialog"] #min-amount').should("have.value", "");
    cy.get('[role="dialog"] #max-amount').should("have.value", "");
    cy.get('[role="dialog"] form button[type="submit"]').click();
    cy.wait("@saveAmountLimits").then(({ request, response }) => {
      expect(request.body).to.deep.equal({ minimum_amount: null, maximum_amount: null });
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"] #amount-limits-title').should("not.exist");
    cy.then(() => cy.request(`/api/products/getProductBySlug/${productSlug}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: productId,
          Minimum_Amount: null,
          Maximum_Amount: null,
        });
      }
    );
    cy.get("@saveAmountLimits.all").should("have.length", 2);
  });

  it("product grades persist decimal prices through create, edit, and delete", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2egrade${suffix}`;
    const subcategorySlug = `e2egradesub${suffix}`;
    const productSlug = `e2egradeproduct${suffix}`;
    const categoryName = `دسته گرید آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته گرید آزمایشی ${suffix}`;
    const productName = `محصول گرید آزمایشی ${suffix}`;
    const description = `شرح گرید ${suffix}`;
    let subcategoryId = 0;
    let gradeId = 0;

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
          seoKeywords: [`grade${suffix}`],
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
            seoKeywords: [`grade-sub${suffix}`],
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
          Description: `grade${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: description,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.intercept("POST", "/api/products/grades").as("createProductGrade");
    cy.intercept("PUT", "/api/products/grades/grade/*").as("updateProductGrade");
    cy.intercept("DELETE", "/api/products/grades/grade/*").as("deleteProductGrade");
    cy.on("window:confirm", (message) => {
      expect(message).to.contain("آیا از حذف این گرید اطمینان دارید؟");
      return true;
    });

    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.contains("tr", productName).find('[aria-label="مدیریت گرید‌های محصول"]').click();
    cy.get('[role="dialog"] #product-grade-title').should("be.visible");
    cy.get('[role="dialog"] input[aria-label="گرید"]').type("a");
    cy.get('[role="dialog"] input[aria-label="قیمت"]').clear().type("10.25");
    cy.get('[role="dialog"] input[aria-label="تخفیف"]').clear().type("1.75");
    cy.get('[role="dialog"] form button[type="submit"]').click();
    cy.wait("@createProductGrade").then(({ request, response }) => {
      expect(request.body).to.include({ productId, grade: "A", price: 10.25, discount: 1.75 });
      expect(response?.statusCode).to.equal(201);
      gradeId = response?.body.ProductGradeId;
      expect(gradeId).to.be.greaterThan(0);
      createdGradeIds.push(gradeId);
    });
    const readProductGrades = () => cy.request(`/api/products/grades?productId=${productId}`);
    cy.then(readProductGrades).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({
        ProductGradeId: gradeId,
        ProductId: productId,
        Grade: "A",
        Price: 10.25,
        discount: 1.75,
      });
    });

    cy.get('[role="dialog"] [aria-label="ویرایش گرید"]').click();
    cy.then(() => {
      cy.get(`[role="dialog"] #grade-${gradeId}`).clear().type("b");
      cy.get(`[role="dialog"] #price-${gradeId}`).clear().type("11.75");
      cy.get(`[role="dialog"] #discount-${gradeId}`).clear().type("2.25");
    });
    cy.get('[role="dialog"]').contains("button", "ذخیره تغییرات").click();
    cy.wait("@updateProductGrade").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/products/grades/grade/${gradeId}`);
      expect(request.body).to.include({ grade: "B", price: "11.75", discount: "2.25" });
      expect(response?.statusCode).to.equal(200);
    });
    cy.then(readProductGrades).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({
        ProductGradeId: gradeId,
        ProductId: productId,
        Grade: "B",
        Price: 11.75,
        discount: 2.25,
      });
    });

    cy.get('[role="dialog"] [aria-label="حذف گرید"]').click();
    cy.wait("@deleteProductGrade").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/products/grades/grade/${gradeId}`);
      expect(response?.statusCode).to.equal(200);
    });
    cy.then(readProductGrades).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.deep.equal([]);
    });
    cy.get('[role="dialog"] button[aria-label="بستن"]').click();
  });

  it("bulk delete removes only the selected product", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ebulk${suffix}`;
    const subcategorySlug = `e2ebulksub${suffix}`;
    const selectedSlug = `e2ebulkselected${suffix}`;
    const unselectedSlug = `e2ebulkuntouched${suffix}`;
    const categoryName = `دسته حذف گروهی ${suffix}`;
    const subcategoryName = `زیردسته حذف گروهی ${suffix}`;
    const selectedName = `محصول انتخاب‌شده ${suffix}`;
    const unselectedName = `محصول انتخاب‌نشده ${suffix}`;
    let subcategoryId = 0;
    let selectedProductId = 0;
    let unselectedProductId = 0;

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
          seoKeywords: [`bulk${suffix}`],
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
            seoKeywords: [`bulk-sub${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
    });

    const createTestProduct = (name: string, slug: string) =>
      cy.request<ProductCreated>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: name,
          Slug: slug,
          Description: `bulk${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: name,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      });

    cy.then(() => createTestProduct(selectedName, selectedSlug)).then(({ status, body }) => {
      expect(status).to.equal(201);
      selectedProductId = body.ProductId;
      productId = selectedProductId;
      expect(selectedProductId).to.be.greaterThan(0);
    });

    cy.then(() => createTestProduct(unselectedName, unselectedSlug)).then(({ status, body }) => {
      expect(status).to.equal(201);
      unselectedProductId = body.ProductId;
      productId = unselectedProductId;
      expect(unselectedProductId).to.be.greaterThan(0);
    });

    cy.intercept("DELETE", "/api/s3/delete").as("deleteSelectedProductStorage");
    cy.intercept("DELETE", "/api/admin/products/*").as("deleteSelectedProducts");
    cy.visit("/admin/products");
    cy.contains("td", selectedName, { timeout: 15000 }).should("be.visible");
    cy.contains("td", unselectedName).should("be.visible");
    cy.get(`[aria-label="انتخاب ${selectedName}"]`).check();
    cy.get(`[aria-label="انتخاب ${unselectedName}"]`).should("not.be.checked");
    cy.contains("1 محصول انتخاب شده").should("be.visible");
    cy.contains("button", "حذف محصولات").click();

    cy.get('[data-testid="delete-confirmation-modal"]')
      .contains("h2", "آیا از حذف محصولات زیر مطمئن هستید؟")
      .should("be.visible");
    cy.get('[data-testid="delete-confirmation-modal"]').contains("p", `1. ${selectedName}`);
    cy.get('[data-testid="delete-confirmation-modal"]').should("not.contain.text", unselectedName);
    cy.get('[data-testid="delete-confirmation-modal"]').contains("button", "لغو").click();
    cy.get("@deleteSelectedProductStorage.all").should("have.length", 0);
    cy.get("@deleteSelectedProducts.all").should("have.length", 0);

    cy.contains("button", "حذف محصولات").click();
    cy.get('[data-testid="delete-confirmation-modal"]').contains("button", "تایید").click();
    cy.wait("@deleteSelectedProductStorage").then(({ request, response }) => {
      expect(request.body).to.deep.equal({ type: "productImages", productId: selectedProductId });
      expect(response?.statusCode).to.equal(200);
    });
    cy.wait("@deleteSelectedProducts").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/admin/products/${selectedProductId}`);
      expect(response?.statusCode).to.equal(200);
    });
    cy.get("@deleteSelectedProducts.all").should("have.length", 1);
    cy.get("@deleteSelectedProductStorage.all").should("have.length", 1);

    cy.then(() =>
      cy.task<{ ProductId: number; Slug: string } | null>("admin:read-bulk-delete-product", {
        productId: selectedProductId,
        slug: selectedSlug,
      })
    ).then((product) => {
      expect(product).to.equal(null);
    });

    cy.then(() =>
      cy.request({
        url: `/api/products/getProductBySlug/${selectedSlug}`,
        failOnStatusCode: false,
      })
    ).then(({ status }) => {
      expect(status).to.equal(404);
    });
    cy.then(() => cy.request(`/api/products/getProductBySlug/${unselectedSlug}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: unselectedProductId,
          Type: unselectedName,
          productSlug: unselectedSlug,
        });
      }
    );
    cy.contains("td", selectedName).should("not.exist");
    cy.contains("td", unselectedName).should("be.visible");
    cy.contains("1 محصول انتخاب شده").should("not.exist");
    cy.get(`[aria-label="انتخاب ${unselectedName}"]`).should("not.be.checked");
  });

  it("searches, filters, and paginates the matching products", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2elist${suffix}`;
    const subcategorySlug = `e2elistsub${suffix}`;
    const categoryName = `دسته فهرست آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته فهرست آزمایشی ${suffix}`;
    const persianDigits = (value: number) =>
      value.toString().replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
    const productNameFor = (index: number) => `محصول فهرست ${suffix} آیتم${persianDigits(index)}`;
    const productSlugFor = (index: number) => `e2elist${suffix}-${index}`;
    const matchingSearchTerm = `آیتم${persianDigits(12)}`;
    const productCount = 31;
    let subcategoryId = 0;
    let selectedCategoryId = 0;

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
          seoKeywords: [`list${suffix}`],
        },
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      selectedCategoryId = body.category.CategoryID;
      categoryId = selectedCategoryId;
      expect(selectedCategoryId).to.be.greaterThan(0);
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
            parentCategoryId: selectedCategoryId,
            seoTitle: `عنوان زیردسته ${suffix}`,
            seoDescription: `شرح زیردسته ${suffix}`,
            seoKeywords: [`list-sub${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
    });

    for (let index = 1; index <= productCount; index += 1) {
      const name = productNameFor(index);
      cy.then(() =>
        cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: name,
            Slug: productSlugFor(index),
            Description: `list${suffix}`,
            CategoryId: selectedCategoryId,
            CategoryContentId: String(subcategoryId),
            Available: index !== productCount,
            Price: "0",
            Discount: "0",
            Name: name,
            SEO_Title: `عنوان محصول ${suffix}`,
            SEO_Description: `شرح محصول ${suffix}`,
          },
        })
      ).then(({ status, body }) => {
        expect(status).to.equal(201);
        expect(body.ProductId).to.be.greaterThan(0);
        createdProductIds.push(body.ProductId);
      });
    }

    cy.intercept("GET", "/api/admin/products*").as("fetchCatalogList");
    cy.visit("/admin/products");
    cy.wait("@fetchCatalogList").then(({ request, response }) => {
      expect(request.url).to.contain("page=1");
      expect(response?.statusCode).to.equal(200);
      expect(response?.body.pagination).to.include({
        currentPage: 1,
        totalPages: 2,
        totalCount: productCount,
      });
      expect(response?.body.data).to.have.length(30);
    });
    cy.get('[data-testid="products-table"] tbody tr').should("have.length", 30);
    cy.get('[data-testid="products-table"]').should("contain.text", productNameFor(productCount));

    cy.intercept({
      method: "GET",
      pathname: "/api/admin/products",
      query: { page: "2", limit: "30" },
    }).as("fetchCatalogPageTwo");
    cy.contains("button", "بعدی").click();
    cy.wait("@fetchCatalogPageTwo").then(({ request, response }) => {
      expect(request.url).to.contain("page=2");
      expect(response?.body.pagination).to.include({ currentPage: 2, totalPages: 2 });
      expect(response?.body.data).to.have.length(1);
      expect(response?.body.data[0]).to.include({
        ProductId: createdProductIds[0],
        productSlug: productSlugFor(1),
      });
    });
    cy.get('[data-testid="products-table"] tbody tr').should("have.length", 1);
    cy.get('[data-testid="products-table"]').should("contain.text", productNameFor(1));

    cy.intercept({
      method: "GET",
      pathname: "/api/admin/products",
      query: { page: "1", limit: "30", q: matchingSearchTerm },
    }).as("fetchSearchedCatalog");
    cy.get('[aria-label="جستجوی محصول"]').type(matchingSearchTerm);
    cy.wait("@fetchSearchedCatalog").then(({ request, response }) => {
      expect(request.url).to.contain("page=1");
      expect(new URL(request.url).searchParams.get("q")).to.equal(matchingSearchTerm);
      expect(response?.body.pagination).to.include({
        currentPage: 1,
        totalPages: 1,
        totalCount: 1,
      });
      expect(response?.body.data).to.have.length(1);
      expect(response?.body.data[0]).to.include({
        ProductId: createdProductIds[11],
        productSlug: productSlugFor(12),
      });
    });
    cy.get('[data-testid="products-table"] tbody tr').should("have.length", 1);
    cy.get('[data-testid="products-table"]').should("contain.text", productNameFor(12));

    cy.intercept({
      method: "GET",
      pathname: "/api/admin/products",
      query: { page: "1", limit: "30" },
    }).as("fetchUnfilteredCatalogAfterSearch");
    cy.get('[aria-label="جستجوی محصول"]').clear();
    cy.wait("@fetchUnfilteredCatalogAfterSearch").then(({ request, response }) => {
      expect(request.url).to.contain("page=1");
      expect(request.url).not.to.contain("q=");
      expect(response?.body.pagination).to.include({
        currentPage: 1,
        totalPages: 2,
        totalCount: productCount,
      });
    });

    cy.contains("button", "فیلتر").click();
    cy.then(() =>
      cy.get('[role="dialog"] [aria-label="دسته‌بندی"]').select(String(selectedCategoryId))
    );
    cy.get('[role="dialog"] [aria-label="زیر دسته‌بندی"]').should("be.enabled");
    cy.then(() =>
      cy.get('[role="dialog"] [aria-label="زیر دسته‌بندی"]').select(String(subcategoryId))
    );
    cy.get('[role="dialog"] [aria-label="وضعیت موجودی"]').select("false");
    cy.intercept("GET", "/api/admin/products*").as("fetchFilteredCatalog");
    cy.get('[role="dialog"]').contains("button", "اعمال").click();
    cy.wait("@fetchFilteredCatalog").then(({ request, response }) => {
      expect(request.url).to.contain(`category=${selectedCategoryId}`);
      expect(request.url).to.contain(`subcategory=${subcategoryId}`);
      expect(request.url).to.contain("available=false");
      expect(response?.body.pagination).to.include({
        currentPage: 1,
        totalPages: 1,
        totalCount: 1,
      });
      expect(response?.body.data).to.have.length(1);
      expect(response?.body.data[0]).to.include({
        ProductId: createdProductIds[productCount - 1],
        Available: false,
      });
    });
    cy.get('[data-testid="products-table"] tbody tr').should("have.length", 1);

    cy.contains("button", "فیلتر فعال").click();
    cy.get('[role="dialog"] [aria-label="وضعیت موجودی"]').select("true");
    cy.intercept("GET", "/api/admin/products*").as("fetchAvailableCatalog");
    cy.get('[role="dialog"]').contains("button", "اعمال").click();
    cy.wait("@fetchAvailableCatalog").then(({ request, response }) => {
      expect(request.url).to.contain(`category=${selectedCategoryId}`);
      expect(request.url).to.contain(`subcategory=${subcategoryId}`);
      expect(request.url).to.contain("available=true");
      expect(response?.body.pagination).to.include({
        currentPage: 1,
        totalPages: 1,
        totalCount: productCount - 1,
      });
      expect(response?.body.data).to.have.length(productCount - 1);
      expect(
        response?.body.data.every((product: { Available: boolean }) => product.Available)
      ).to.equal(true);
    });
    cy.get('[data-testid="products-table"] tbody tr').should("have.length", productCount - 1);
    cy.get('[data-testid="products-table"] tbody tr').should(
      "not.contain.text",
      productNameFor(31)
    );

    cy.contains("button", "فیلتر فعال").click();
    cy.get('[role="dialog"]').contains("button", "تنظیم مجدد").click();
    cy.intercept("GET", "/api/admin/products*").as("fetchUnfilteredCatalog");
    cy.get('[role="dialog"]').contains("button", "اعمال").click();
    cy.wait("@fetchUnfilteredCatalog").then(({ request, response }) => {
      expect(request.url).to.contain("page=1");
      expect(request.url).not.to.contain("category=");
      expect(request.url).not.to.contain("subcategory=");
      expect(request.url).not.to.contain("available=");
      expect(response?.body.pagination).to.include({
        currentPage: 1,
        totalPages: 2,
        totalCount: productCount,
      });
    });
    cy.get('[data-testid="products-table"] tbody tr').should("have.length", 30);
    cy.intercept({
      method: "GET",
      pathname: "/api/admin/products",
      query: { page: "2", limit: "30" },
    }).as("fetchUnfilteredCatalogPageTwo");
    cy.contains("button", "بعدی").click();
    cy.wait("@fetchUnfilteredCatalogPageTwo").then(({ request, response }) => {
      expect(request.url).to.contain("page=2");
      expect(response?.body.pagination.currentPage).to.equal(2);
      expect(response?.body.data).to.have.length(1);
    });
    cy.get('[data-testid="products-table"] tbody tr').should("have.length", 1);
    cy.get('[data-testid="products-table"]').should("contain.text", productNameFor(1));
  });
});
