export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type ProductQrRead = {
  ProductId: number;
  QrCode_key: string | null;
  QrCode_expiryDays: string | null;
  categorySlug: string;
  subCategorySlug: string;
  productSlug: string;
};

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.intercept("POST", "/api/auth/login").as("qrAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@qrAdminLogin", { log: false }).its("response.statusCode").should("eq", 200);
  });
}

describe("admin product QR access", () => {
  let categoryId = 0;
  let productId = 0;
  let restoreAdminForCleanup = false;

  beforeEach(() => {
    categoryId = 0;
    productId = 0;
    restoreAdminForCleanup = false;
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (restoreAdminForCleanup) loginAsAdmin();

    if (productId > 0) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${productId}`,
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

  it("normal and never-expiring unique QR codes match their public access rules", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2eqr${suffix}`;
    const subcategorySlug = `e2eqrsub${suffix}`;
    const productSlug = `e2eqrproduct${suffix}`;
    const categoryName = `دسته QR آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته QR آزمایشی ${suffix}`;
    const productName = `محصول QR آزمایشی ${suffix}`;
    let subcategoryId = 0;
    let uniqueKey = "";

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
          seoTitle: `عنوان دسته QR ${suffix}`,
          seoDescription: `شرح دسته QR ${suffix}`,
          seoKeywords: [`qr${suffix}`],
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
            seoTitle: `عنوان زیردسته QR ${suffix}`,
            seoDescription: `شرح زیردسته QR ${suffix}`,
            seoKeywords: [`qr-sub${suffix}`],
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
          Description: `qr${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: `شرح محصول QR ${suffix}`,
          SEO_Title: `عنوان محصول QR ${suffix}`,
          SEO_Description: `شرح محصول QR ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.intercept("POST", "/api/products/qrCode").as("createProductQr");
    cy.intercept("DELETE", "/api/products/qrCode").as("deleteProductQr");
    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.contains("tr", productName).find('[aria-label="کد QR"]').click();
    cy.contains("h1", "تولید کد QR").should("be.visible");

    const baseUrl = Cypress.config("baseUrl")!;
    const publicPath = `/products/${categorySlug}/${subcategorySlug}/${productSlug}`;
    cy.contains("button", "تولید کد QR برای لینک محصول").click();
    cy.contains("strong", "لینک:").parent().should("contain.text", `${baseUrl}${publicPath}`);
    cy.get("canvas").should(($canvas) => {
      const image = ($canvas[0] as HTMLCanvasElement).toDataURL("image/png");
      expect(image).to.match(/^data:image\/png;base64,/);
    });

    cy.get('[aria-label="مدت زمان اعتبار"]').select("");
    cy.contains("button", "تولید کد QR با لینک یکتا").click();
    cy.contains("h2", "هشدار: ایجاد لینک یکتا").should("be.visible");
    cy.contains("button", "بله، تولید کن").click();
    cy.wait("@createProductQr").then(({ request, response }) => {
      expect(request.body).to.include({ productId, qrCodeExpiryDays: "never" });
      assert.isString(request.body.qrCodeKey);
      assert.notEqual(request.body.qrCodeKey, "");
      uniqueKey = request.body.qrCodeKey;
      expect(response?.statusCode).to.equal(200);
      expect(response?.body.product).to.include({
        ProductId: productId,
        QrCode_Key: uniqueKey,
        QrCode_expiryDays: "never",
      });
    });

    cy.request<ProductQrRead>(`/api/products/getProductBySlug/${productSlug}`).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: productId,
          QrCode_key: uniqueKey,
          QrCode_expiryDays: "never",
          categorySlug,
          subCategorySlug: subcategorySlug,
          productSlug,
        });
      }
    );

    const publicUrl = `${baseUrl}${publicPath}`;
    cy.then(() => {
      restoreAdminForCleanup = true;
      cy.clearCookies();
    });
    cy.request({ url: publicUrl, failOnStatusCode: false }).its("status").should("equal", 404);
    cy.request({ url: `${publicUrl}?key=wrong-${suffix}`, failOnStatusCode: false })
      .its("status")
      .should("equal", 404);
    cy.then(() =>
      cy.request({
        url: `${publicUrl}?key=${encodeURIComponent(uniqueKey)}`,
        failOnStatusCode: false,
      })
    ).then(({ status, body }) => {
      const responseBody = typeof body === "string" ? body : JSON.stringify(body);
      expect(status, responseBody.replace(/\s+/g, " ").slice(0, 500)).to.equal(200);
      expect(
        responseBody,
        "the public product response should contain its product heading"
      ).to.include("product-dossier-title");
      expect(responseBody).to.include(productName);
    });

    loginAsAdmin();
    cy.then(() => {
      restoreAdminForCleanup = false;
    });
    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.contains("tr", productName).find('[aria-label="کد QR"]').click();
    cy.contains("button", "حذف کد QR یکتا").scrollIntoView().should("be.visible").click();
    cy.wait("@deleteProductQr").then(({ request, response }) => {
      expect(request.body).to.deep.equal({ productId });
      expect(response?.statusCode).to.equal(200);
    });
    cy.request<ProductQrRead>(`/api/products/getProductBySlug/${productSlug}`).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: productId,
          QrCode_key: null,
          QrCode_expiryDays: null,
        });
      }
    );

    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.contains("tr", productName).find('[aria-label="کد QR"]').click();
    cy.get('[aria-label="مدت زمان اعتبار"]').select("1");
    cy.contains("button", "تولید کد QR با لینک یکتا").click();
    cy.contains("h2", "هشدار: ایجاد لینک یکتا").should("be.visible");
    cy.contains("button", "بله، تولید کن").click();
    let regeneratedKey = "";
    let regeneratedExpiry = "";
    cy.wait("@createProductQr").then(({ request, response }) => {
      expect(request.body.productId).to.equal(productId);
      expect(request.body.qrCodeKey).not.to.equal(uniqueKey);
      regeneratedKey = request.body.qrCodeKey;
      regeneratedExpiry = request.body.qrCodeExpiryDays;
      const expiryTime = Date.parse(regeneratedExpiry);
      expect(expiryTime).to.be.greaterThan(Date.now());
      expect(expiryTime).to.be.lessThan(Date.now() + 2 * 24 * 60 * 60 * 1000);
      expect(response?.statusCode).to.equal(200);
    });
    cy.request<ProductQrRead>(`/api/products/getProductBySlug/${productSlug}`).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          ProductId: productId,
          QrCode_key: regeneratedKey,
          QrCode_expiryDays: regeneratedExpiry,
        });
      }
    );
  });
});
