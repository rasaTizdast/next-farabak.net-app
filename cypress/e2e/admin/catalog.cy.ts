export {};

type CategoryCreated = {
  category: { CategoryID: number };
};

type SubcategoryCreated = {
  subcategory: { CategoryContentId: number };
};

type OverviewDetailCreated = {
  savedDetails: Array<{ ProductOverviewDetailsId: number }>;
};

type ProductCreated = {
  ProductId: number;
};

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
    cy.intercept("POST", "/api/auth/login").as("catalogAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@catalogAdminLogin", { log: false }).its("response.statusCode").should("eq", 200);
  });
}

describe("admin product catalog", () => {
  let categoryId = 0;
  let overviewDetailId = 0;
  let productId = 0;

  beforeEach(() => {
    categoryId = 0;
    overviewDetailId = 0;
    productId = 0;
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (productId > 0) {
      cy.request({
        method: "DELETE",
        url: "/api/s3/delete",
        body: { type: "productImages", productId },
        failOnStatusCode: false,
      });
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${productId}`,
        failOnStatusCode: false,
      });
    }
    if (overviewDetailId > 0) {
      cy.request({
        method: "DELETE",
        url: `/api/productOverviewDetails/delete/${overviewDetailId}`,
        failOnStatusCode: false,
      });
    }
    if (categoryId > 0) {
      cy.request({
        method: "DELETE",
        url: "/api/categories/delete",
        body: { categoryId },
        failOnStatusCode: false,
      });
    }
  });

  it("seven-step product creation persists every section", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ecatalog${suffix}`;
    const subcategorySlug = `e2ecatalogsub${suffix}`;
    const productSlug = `e2eproduct${suffix}`;
    const categoryName = `دسته محصول آزمایشی ${suffix}`;
    const subcategoryName = `زیر‌دسته محصول آزمایشی ${suffix}`;
    const productName = `محصول آزمایشی ${suffix}`;
    const shortDescription = `شرح کوتاه محصول ${suffix}`;
    const keyword = `catalog${suffix}`;
    const seoTitle = `عنوان سئوی محصول ${suffix}`;
    const seoDescription = `شرح سئوی محصول آزمایشی ${suffix}`;
    const overviewTitle = `نمای محصول ${suffix}`;
    const overviewDescription = `جزئیات نمای محصول ${suffix}`;
    const articleText = `مقاله محصول آزمایشی ${suffix}`;
    const featureText = `ویژگی محصول ${suffix}`;
    const specTitle = `وزن ${suffix}`;
    const specDescription = `۲۵۰ گرم ${suffix}`;
    const faqQuestion = `پرسش محصول ${suffix} چیست؟`;
    const faqAnswer = `پاسخ محصول ${suffix}`;
    const overviewImageName = `e2e-overview-${suffix}.png`;
    const productPath = `/products/${categorySlug}/${subcategorySlug}/${productSlug}`;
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
          seoKeywords: [`category${suffix}`],
        },
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      categoryId = body.category.CategoryID;
      expect(categoryId, "test category id").to.be.greaterThan(0);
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
            seoKeywords: [`subcategory${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId, "test subcategory id").to.be.greaterThan(0);
    });

    cy.intercept("GET", "/api/categories/getAll").as("loadCatalogCategories");
    cy.visit("/admin/products");
    cy.wait("@loadCatalogCategories").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      const createdCategory = (response?.body as Array<{ CategoryID: number; Slug: string }>).find(
        (category) => category.CategoryID === categoryId
      );
      expect(createdCategory, "created category in product form options").to.include({
        CategoryID: categoryId,
        Slug: categorySlug,
      });
    });
    cy.get("main").contains("h1", "مدیریت محصولات").should("be.visible");
    cy.get('[data-testid="new-product-button"]').click();
    cy.get('[role="dialog"] #new-product-wizard-title').should("be.visible");
    cy.then(() =>
      cy
        .get(`[data-testid="product-category"] option[value="${categoryId}"]`)
        .should("contain.text", categoryName)
    );

    cy.get('[data-testid="product-name"]').type(productName);
    cy.get('[data-testid="product-slug"]').type(productSlug);
    cy.then(() => cy.get('[data-testid="product-category"]').select(String(categoryId)));
    cy.then(() => cy.get(`[data-testid="subcategory-button-${subcategoryId}"]`).click());
    cy.get('[data-testid="product-price"]').type("123.45");
    cy.get('[data-testid="product-discount"]').type("12.34");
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
    cy.get('[data-testid="product-available"]').should("have.value", "true");

    cy.get('[aria-label="مرحله 2: بررسی محصول"]').click();
    cy.get('[data-testid="add-feature-button"]').click();
    cy.get('[data-testid="product-feature-0"]').type(featureText);

    cy.get('[aria-label="مرحله 3: توضیحات محصول"]').click();
    cy.intercept("POST", "/api/admin/products/createNewProduct", (request) => {
      request.continue((response) => {
        productId = (response.body as ProductCreated | undefined)?.ProductId ?? productId;
      });
    }).as("createProduct");
    cy.contains("button", "ساخت توضیحات محصول جدید").click();
    cy.get('[role="dialog"]')
      .last()
      .within(() => {
        cy.get('input[aria-label="عنوان"]').type(overviewTitle).should("have.value", overviewTitle);
        cy.get('textarea[aria-label="توضیحات"]')
          .type(overviewDescription)
          .should("have.value", overviewDescription);
        cy.get('input[type="file"]').selectFile(
          {
            contents: Cypress.Buffer.from(pixelPngBase64, "base64"),
            fileName: overviewImageName,
            mimeType: "image/png",
          },
          { force: true }
        );
        cy.contains("p", "تصویر انتخاب شد").should("be.visible");
        cy.intercept("POST", "/api/productOverviewDetails/create").as("createOverviewDetail");
        cy.contains("button", "ایجاد").click();
      });
    cy.wait("@createOverviewDetail").then(({ response }) => {
      const body = response?.body as OverviewDetailCreated | undefined;
      expect(response?.statusCode).to.equal(201);
      overviewDetailId = body?.savedDetails[0]?.ProductOverviewDetailsId ?? 0;
      expect(overviewDetailId, "test overview detail id").to.be.greaterThan(0);
    });
    cy.get("@createProduct.all").should("have.length", 0);
    cy.get('[role="dialog"]').should("have.length", 1);
    cy.then(() => cy.get(`[data-testid="overview-detail-select-${overviewDetailId}"]`).click());
    cy.then(() =>
      cy
        .get(`[data-testid="overview-detail-select-${overviewDetailId}"]`)
        .should("contain.text", "انتخاب شده")
    );

    cy.get('[aria-label="مرحله 4: مقاله محصول"]').click();
    cy.get('#wizard-section-productBlog [contenteditable="true"]').type(articleText);

    cy.get('[aria-label="مرحله 5: مشخصات"]').click();
    cy.get('[data-testid="add-spec-button"]').click();
    cy.get('[data-testid="spec-title-0"]').type(specTitle);
    cy.get('[data-testid="spec-description-0"]').type(specDescription);

    cy.get('[aria-label="مرحله 6: سوالات متداول"]').click();
    cy.get('[data-testid="add-faq-button"]').click();
    cy.get('[data-testid="faq-question-0"]').type(faqQuestion);
    cy.get('[data-testid="faq-answer-0"]').type(faqAnswer);

    cy.get('[aria-label="مرحله 7: پیش‌نمایش"]').click();
    cy.get("#wizard-section-preview")
      .should("contain.text", productName)
      .and("contain.text", shortDescription)
      .and("contain.text", seoTitle)
      .and("contain.text", keyword)
      .and("contain.text", featureText)
      .and("contain.text", overviewTitle)
      .and("contain.text", articleText ? "دارد" : "ندارد")
      .and("contain.text", specTitle)
      .and("contain.text", faqQuestion);

    cy.intercept("PATCH", "/api/admin/products/*/updateImages").as("saveProductImages");
    cy.intercept("POST", "/api/productOverview").as("saveProductFeatures");
    cy.intercept("POST", "/api/productOverviewDetails").as("saveProductOverviewDetails");
    cy.intercept("POST", "/api/specs").as("saveProductSpecs");
    cy.intercept("POST", "/api/faqs").as("saveProductFaqs");
    cy.get('[data-testid="create-product-button"]').click();

    cy.wait("@createProduct").then(({ response }) => {
      const product = response?.body as ProductCreated | undefined;
      expect(response?.statusCode).to.equal(201);
      productId = product?.ProductId ?? 0;
      expect(productId, "test product id").to.be.greaterThan(0);
    });
    cy.wait("@saveProductImages").its("response.statusCode").should("eq", 200);
    cy.wait("@saveProductFeatures").its("response.statusCode").should("eq", 200);
    cy.wait("@saveProductOverviewDetails").its("response.statusCode").should("eq", 200);
    cy.wait("@saveProductSpecs").its("response.statusCode").should("eq", 200);
    cy.wait("@saveProductFaqs").its("response.statusCode").should("eq", 200);
    cy.get('[role="dialog"] #new-product-wizard-title', { timeout: 15000 }).should("not.exist");

    cy.then(() => cy.request(`/api/products/getProductBySlug/${productSlug}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: productId,
          Name: shortDescription,
          Type: productName,
          productSlug,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          categorySlug,
          subCategorySlug: subcategorySlug,
          Available: true,
          Description: keyword,
          SEO_Title: seoTitle,
          SEO_Description: seoDescription,
        });
        expect(Number(body.Price)).to.equal(123.45);
        expect(Number(body.Discount)).to.equal(12.34);
        expect(body.img1).to.equal(`_products/${productId}/${productSlug}-mini.png`);
        expect(body.img2).to.equal(`_products/${productId}/${productSlug}-banner.png`);
        expect(body.productBlog).to.contain(articleText);
      }
    );

    cy.then(() => cy.request(`/api/productOverview/getProductOverview/${productId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: productId,
          ProductName: productName,
          Property1: featureText,
        });
      }
    );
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
      expect(body[0].Img).to.contain(`/${overviewImageName.replace(/\.png$/, "")}.png`);
    });
    cy.then(() => cy.request(`/api/specs/${productId}`)).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({ Title: specTitle, Description: specDescription });
    });
    cy.then(() => cy.request(`/api/faqs/product/${productId}`)).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.have.length(1);
      expect(body[0]).to.include({ Title: faqQuestion, Description: faqAnswer });
    });

    cy.visit(productPath);
    cy.get("h1#product-dossier-title", { timeout: 15000 }).should("contain.text", productName);
    cy.contains(featureText).should("be.visible");
    cy.contains("nav[aria-label='بخش‌های محصول'] a", "توضیحات تکمیلی").click();
    cy.get("#blog").should("contain.text", articleText);
    cy.get("#specs").should("contain.text", specTitle).and("contain.text", specDescription);
    cy.get("#faq").should("contain.text", faqQuestion);
  });
});
