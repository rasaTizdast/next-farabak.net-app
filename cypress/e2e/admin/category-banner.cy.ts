export {};

type CreatedCategory = {
  category: { CategoryID: number; Name: string; Slug: string; Banner: string | null };
};

type CategoryBannerUpload = {
  uploadUrl: string;
  key: string;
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
    cy.intercept("POST", "/api/auth/login").as("categoryBannerAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@categoryBannerAdminLogin", { log: false })
      .its("response.statusCode")
      .should("eq", 200);
  });
}

describe("admin category banners", () => {
  let categoryId = 0;
  let bannerKey = "";
  let bannerDeleted = false;

  beforeEach(() => {
    categoryId = 0;
    bannerKey = "";
    bannerDeleted = false;

    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (categoryId > 0) {
      cy.request({
        method: "DELETE",
        url: "/api/categories/delete",
        body: { categoryId },
        failOnStatusCode: false,
      })
        .then(({ status }) => {
          expect(status, "exact test category cleanup").to.equal(200);
          return cy.request("GET", "/api/categories/getAll");
        })
        .then(({ body }) => {
          expect(
            body.some((category: { CategoryID: number }) => category.CategoryID === categoryId),
            "test category removed"
          ).to.equal(false);
        });
    }

    if (bannerKey && !bannerDeleted) {
      cy.request({
        method: "DELETE",
        url: "/api/s3/delete",
        body: { type: "categoryBanner", key: bannerKey },
        failOnStatusCode: false,
      }).then(({ status, body }) => {
        expect(status, "exact test banner cleanup").to.equal(200);
        expect(body.deletedKey).to.equal(`categoryBanners/${bannerKey}`);
        bannerDeleted = true;
      });
    }
  });

  it("uploads and removes only its category banner", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categoryName = `دسته بنر آزمایشی ${suffix}`;
    const categorySlug = `e2ebanner${suffix}`;
    const bannerBytes = Cypress.Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/nxoAAAAASUVORK5CYII=",
      "base64"
    );

    loginAsAdmin();
    cy.intercept("GET", "/api/categories/getAll").as("loadCategories");
    cy.visit("/admin/products/categories");
    cy.wait("@loadCategories", { timeout: 30000 }).its("response.statusCode").should("eq", 200);
    cy.get("main").contains("h1", "مدیریت دسته‌بندی‌ها").should("be.visible");
    cy.contains("button", "ساخت دسته‌بندی یا زیردسته‌بندی جدید").click();
    cy.get('[role="dialog"]', { timeout: 15000 }).should(
      "have.attr",
      "aria-label",
      "دسته‌بندی جدید"
    );
    cy.get('[role="dialog"] #category-name').type(categoryName);
    cy.get('[role="dialog"] #category-slug').type(categorySlug);
    cy.get('[role="dialog"] #seo-title').type(`عنوان بنر ${suffix}`);
    cy.get('[role="dialog"] #seo-description').type(`توضیحات بنر ${suffix}`);
    cy.get('[role="dialog"] #seo-keywords').type(`e2ebanner${suffix}{enter}`);
    cy.get('[role="dialog"] #category-banner').selectFile(
      {
        contents: bannerBytes,
        fileName: "test-category-banner.png",
        mimeType: "image/png",
      },
      { force: true }
    );
    cy.contains('[role="dialog"]', "تصویر انتخاب شد").should("be.visible");

    cy.intercept("POST", "/api/s3/upload").as("presignCategoryBanner");
    cy.intercept("PUT", "**").as("uploadCategoryBanner");
    cy.intercept("POST", "/api/categories/createCategory").as("createCategoryWithBanner");
    cy.get('[role="dialog"]').contains("button", "ثبت").click();
    cy.wait("@presignCategoryBanner").then(({ request, response }) => {
      expect(request.body).to.include({ type: "categoryBanner", categorySlug });
      expect(response?.statusCode).to.equal(200);
      const upload = response?.body as CategoryBannerUpload | undefined;
      bannerKey = upload?.key ?? "";
      expect(bannerKey, "exact uploaded banner key").to.equal(`${categorySlug}/banner.png`);
    });
    cy.wait("@uploadCategoryBanner").then(({ request, response }) => {
      expect(request.method).to.equal("PUT");
      expect(new URL(request.url).pathname).to.include(bannerKey);
      expect(response?.statusCode).to.be.oneOf([200, 204]);
    });
    cy.wait("@createCategoryWithBanner").then(({ response }) => {
      const created = response?.body as CreatedCategory | undefined;
      categoryId = created?.category.CategoryID ?? 0;
      expect(response?.statusCode).to.equal(201);
      expect(categoryId, "test category ID").to.be.greaterThan(0);
      expect(created?.category).to.include({
        CategoryID: categoryId,
        Name: categoryName,
        Slug: categorySlug,
        Banner: bannerKey,
      });
    });
    cy.get('[role="dialog"]').should("not.exist");

    cy.request("GET", "/api/categories/getAll").then(({ body }) => {
      const category = body.find((row: { CategoryID: number }) => row.CategoryID === categoryId);
      expect(category).to.not.equal(undefined);
      expect(category.Banner).to.equal(bannerKey);
    });

    cy.contains("td", categoryName)
      .closest("tr")
      .within(() => cy.contains("button", "ویرایش").click());
    cy.get('[role="dialog"] #edit-category-banner').should("exist");
    cy.get('[role="dialog"] img[alt="پیش‌نمایش بنر"]').should("be.visible");
    cy.intercept("PATCH", "/api/categories/editCategory").as("removeCategoryBanner");
    cy.intercept("DELETE", "/api/s3/delete").as("deleteCategoryBannerObject");
    cy.get('[role="dialog"]').contains("button", "حذف بنر").click();
    cy.get('[role="dialog"] img[alt="پیش‌نمایش بنر"]').should("not.exist");
    cy.get('[role="dialog"]').contains("button", "ذخیره تغییرات").click();
    cy.wait("@removeCategoryBanner").then(({ request, response }) => {
      expect(request.body).to.include({
        Type: "category",
        CategoryID: categoryId,
        Banner: null,
      });
      expect(response?.statusCode).to.equal(200);
    });
    cy.wait("@deleteCategoryBannerObject").then(({ request, response }) => {
      expect(request.body).to.deep.equal({ type: "categoryBanner", key: bannerKey });
      expect(response?.statusCode).to.equal(200);
      expect(response?.body.deletedKey).to.equal(`categoryBanners/${bannerKey}`);
      bannerDeleted = true;
    });

    cy.get('[role="dialog"]').should("not.exist");
    cy.request("GET", "/api/categories/getAll").then(({ body }) => {
      const category = body.find((row: { CategoryID: number }) => row.CategoryID === categoryId);
      expect(category).to.not.equal(undefined);
      expect(category.Banner).to.equal(null);
    });
  });
});
