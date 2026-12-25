type CreatedProduct = {
  ProductId: number;
};

Cypress.on("uncaught:exception", (error) => {
  const normalizedMessage = error.message.replaceAll("\u200B", "");
  if (
    normalizedMessage.includes(
      "'UnmatchedMainRoute [Prerender]' cannot have a negative time stamp."
    )
  ) {
    return false;
  }
});

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.intercept("POST", "/api/auth/login").as("categoryAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@categoryAdminLogin", { log: false }).its("response.statusCode").should("eq", 200);
  });
}

describe("admin category hierarchy", () => {
  let categoryId = 0;
  let productId = 0;

  beforeEach(() => {
    categoryId = 0;
    productId = 0;
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (productId > 0) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${productId}`,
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

  it("creates, edits, publishes, guards, and removes only its category hierarchy", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ecategory${suffix}`;
    const subcategorySlug = `e2esubcategory${suffix}`;
    const productSlug = `e2eproduct${suffix}`;
    const categoryName = `دسته آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته آزمایشی ${suffix}`;
    const productName = `محصول آزمایشی ${suffix}`;
    const initialSeoTitle = `عنوان اولیه ${suffix}`;
    const updatedSeoTitle = `عنوان ویرایش‌شده ${suffix}`;
    const categoryKeyword = `e2ekeyword${suffix}`;
    const updatedTopBlog = `راهنمای دسته آزمایشی ${suffix}`;
    const categoryPath = `/products/${categorySlug}`;
    const subcategoryPath = `${categoryPath}/${subcategorySlug}`;
    let subcategoryId = 0;

    loginAsAdmin();
    cy.intercept("GET", "/api/categories/getAll").as("loadCategoryHierarchy");
    cy.visit("/admin/products/categories");
    cy.wait("@loadCategoryHierarchy", { timeout: 30000 })
      .its("response.statusCode")
      .should("eq", 200);
    cy.get("main").contains("h1", "مدیریت دسته‌بندی‌ها").should("be.visible");
    cy.contains("button", "ساخت دسته‌بندی یا زیردسته‌بندی جدید").click();
    cy.get('[role="dialog"]', { timeout: 15000 }).should(
      "have.attr",
      "aria-label",
      "دسته‌بندی جدید"
    );
    cy.get('[role="dialog"] #category-name').type(categoryName);
    cy.get('[role="dialog"] #category-slug').type(categorySlug);
    cy.get('[role="dialog"] #seo-title').type(initialSeoTitle);
    cy.get('[role="dialog"] #seo-description').type(`توضیحات دسته ${suffix}`);
    cy.get('[role="dialog"] #seo-keywords').type(`${categoryKeyword}{enter}`);
    cy.get('[role="dialog"] [contenteditable="true"][aria-label="متن بالای صفحه"]').type(
      `متن اولیه ${suffix}`
    );
    cy.intercept("POST", "/api/categories/createCategory").as("createCategory");
    cy.get('[role="dialog"]').contains("button", "ثبت").click();
    cy.wait("@createCategory").then(({ response }) => {
      expect(response?.statusCode).to.equal(201);
      categoryId = response?.body.category.CategoryID ?? 0;
      expect(categoryId, "created category ID").to.be.greaterThan(0);
      expect(response?.body.category).to.include({ Name: categoryName, Slug: categorySlug });
    });
    cy.get('[role="dialog"]').should("not.exist");

    cy.contains("button", "ساخت دسته‌بندی یا زیردسته‌بندی جدید").click();
    cy.get('[role="dialog"] [data-testid="newSubCategoryButton"]').click();
    cy.get('[role="dialog"]').should("have.attr", "aria-label", "زیردسته‌بندی جدید");
    cy.then(() => cy.get('[role="dialog"] #parent-category').select(String(categoryId)));
    cy.get('[role="dialog"] #category-name').type(subcategoryName);
    cy.get('[role="dialog"] #category-slug').type(subcategorySlug);
    cy.get('[role="dialog"] #seo-title').type(`عنوان زیردسته ${suffix}`);
    cy.get('[role="dialog"] #seo-description').type(`توضیحات زیردسته ${suffix}`);
    cy.intercept("POST", "/api/categories/createSubcategory").as("createSubcategory");
    cy.get('[role="dialog"]').contains("button", "ثبت").click();
    cy.wait("@createSubcategory").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      subcategoryId = response?.body.subcategory.CategoryContentId ?? 0;
      expect(subcategoryId, "created subcategory ID").to.be.greaterThan(0);
      expect(response?.body.subcategory).to.include({
        Name: subcategoryName,
        Slug: subcategorySlug,
        CategoryID: categoryId,
      });
    });
    cy.get('[role="dialog"]').should("not.exist");

    cy.then(() =>
      cy.request<CreatedProduct>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: productName,
          Slug: productSlug,
          Description: `توضیح محصول ${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "100000",
          Discount: "0",
          Name: productName,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `توضیحات محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId, "created product ID").to.be.greaterThan(0);
    });

    cy.request("GET", "/api/categories/getAll").then(({ body }) => {
      const category = body.find((item: { CategoryID: number }) => item.CategoryID === categoryId);
      assert.isDefined(category);
      expect(category.SEO_Details.SEO_Title).to.equal(initialSeoTitle);
      expect(category.SEO_Details.SEO_Keywords).to.equal(categoryKeyword);
      expect(category.Subcategories[0]).to.include({
        CategoryContentId: subcategoryId,
        CategoryID: categoryId,
        Slug: subcategorySlug,
      });
    });

    cy.visit(categoryPath);
    cy.title().should("contain", initialSeoTitle);
    cy.contains(productName).should("be.visible");
    cy.get(`nav a[href="${categoryPath}"]`).should("have.attr", "aria-current", "page");
    cy.get(`a[href="${subcategoryPath}/${productSlug}"]`).should("be.visible");

    cy.visit(subcategoryPath);
    cy.contains(productName).should("be.visible");
    cy.get(`nav a[href="${categoryPath}"]`).should("be.visible");
    cy.get(`nav a[href="${subcategoryPath}"]`).should("have.attr", "aria-current", "page");

    cy.visit("/admin/products/categories");
    cy.contains("td", categoryName)
      .closest("tr")
      .within(() => cy.contains("button", "ویرایش").click());
    cy.get('[role="dialog"] #edit-seo-title').should("have.value", initialSeoTitle);
    cy.get('[role="dialog"] button').contains(categoryKeyword).should("exist");
    cy.get('[role="dialog"] #edit-seo-title').clear().type(updatedSeoTitle);
    cy.get('[role="dialog"] [contenteditable="true"][aria-label="بلاگ بالای صفحه (ویرایشگر)"]')
      .clear()
      .type(updatedTopBlog);
    cy.intercept("PATCH", "/api/categories/editCategory").as("editCategory");
    cy.get('[role="dialog"]').contains("button", "ذخیره تغییرات").click();
    cy.wait("@editCategory").its("response.statusCode").should("eq", 200);
    cy.get('[role="dialog"]').should("not.exist");

    cy.visit(categoryPath);
    cy.title().should("contain", updatedSeoTitle);
    cy.contains(updatedTopBlog).should("exist");
    const categoryGuideLabel = `راهنمای انتخاب ${categoryName}`;
    let stableDetails: HTMLDetailsElement | null = null;
    let stableSince = 0;
    let clickedDetails: HTMLDetailsElement | null = null;
    cy.contains("details", categoryGuideLabel).should(($details) => {
      expect($details).to.have.length(1);
      const currentDetails = $details[0] as HTMLDetailsElement;
      if (clickedDetails) {
        expect(currentDetails.open, "category guide remains open after activation").to.equal(true);
        return;
      }
      expect(currentDetails.open).to.equal(false);
      if (currentDetails !== stableDetails) {
        stableDetails = currentDetails;
        stableSince = Date.now();
      }
      expect(Date.now() - stableSince, "category guide DOM has settled").to.be.at.least(1_000);
      const summary = currentDetails.querySelector("summary");
      expect(summary, "category guide has a summary").not.to.equal(null);
      summary!.click();
      expect(currentDetails.open, "category guide opens after its summary is clicked").to.equal(
        true
      );
      clickedDetails = currentDetails;
    });
    cy.contains("details", categoryGuideLabel).should(($details) => {
      expect($details).to.have.length(1);
      const currentDetails = $details[0] as HTMLDetailsElement;
      expect(currentDetails.open, "category guide opens after its summary is clicked").to.equal(
        true
      );
    });
    cy.contains(updatedTopBlog).scrollIntoView().should("be.visible");
    cy.contains(productName).should("be.visible");

    cy.visit("/admin/products/categories");
    cy.contains("td", categoryName)
      .closest("tr")
      .within(() => cy.contains("button", "مشاهده زیردسته‌بندی").click());
    cy.contains("td", subcategoryName)
      .closest("tr")
      .within(() => cy.contains("button", "حذف").click());
    cy.get('[role="dialog"]').contains("button", "بله، حذف کن").click();
    cy.get('[role="dialog"] input[placeholder="نام را وارد کنید"]').type(subcategoryName);
    cy.intercept("DELETE", "/api/categories/delete").as("deleteCategoryRecord");
    cy.get('[role="dialog"]').contains("button", "بله، حذف کن").click();
    cy.wait("@deleteCategoryRecord").its("response.statusCode").should("eq", 409);
    cy.get('[role="dialog"]').should("be.visible");
    cy.get('[role="dialog"]').contains("button", "انصراف").click();
    cy.get('[role="dialog"]').should("not.exist");
    cy.contains("td", subcategoryName).should("be.visible");

    cy.contains("td", categoryName)
      .closest("tr")
      .within(() => cy.contains("button", "حذف").click());
    cy.get('[role="dialog"] p').should("contain.text", "محصولات حذف نمی‌شوند");
    cy.get('[role="dialog"] input[placeholder="نام را وارد کنید"]').type(categoryName);
    cy.get('[role="dialog"]').contains("button", "انصراف").click();
    cy.get('[role="dialog"]').should("not.exist");
    cy.contains("td", categoryName).should("be.visible");

    cy.contains("td", categoryName)
      .closest("tr")
      .within(() => cy.contains("button", "حذف").click());
    cy.get('[role="dialog"] input[placeholder="نام را وارد کنید"]').type(categoryName);
    cy.get('[role="dialog"]').contains("button", "بله، حذف کن").click();
    cy.wait("@deleteCategoryRecord").its("response.statusCode").should("eq", 409);
    cy.contains("td", categoryName).should("be.visible");
    cy.request(`/api/products/getProductBySlug/${productSlug}`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include({
        ProductId: productId,
        CategoryId: categoryId,
        CategoryContentId: String(subcategoryId),
        productSlug,
        categorySlug,
        subCategorySlug: subcategorySlug,
      });
    });
    cy.request("GET", "/api/categories/getAll").then(({ body }) => {
      const category = body.find((item: { CategoryID: number }) => item.CategoryID === categoryId);
      expect(
        category.Subcategories.some(
          (item: { CategoryContentId: number }) => item.CategoryContentId === subcategoryId
        )
      ).to.equal(true);
    });

    cy.then(() =>
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${productId}`,
      })
    ).then(({ status }) => {
      expect(status).to.equal(200);
      productId = 0;
    });
    cy.request({ url: `/api/products/getProductBySlug/${productSlug}`, failOnStatusCode: false })
      .its("status")
      .should("eq", 404);

    cy.get('[role="dialog"]').contains("button", "انصراف").click();
    cy.contains("td", categoryName)
      .closest("tr")
      .within(() => cy.contains("button", "حذف").click());
    cy.get('[role="dialog"] input[placeholder="نام را وارد کنید"]').type(categoryName);
    cy.get('[role="dialog"]').contains("button", "بله، حذف کن").click();
    cy.wait("@deleteCategoryRecord").its("response.statusCode").should("eq", 200);

    cy.request("GET", "/api/categories/getAll").then(({ body }) => {
      expect(body.some((item: { CategoryID: number }) => item.CategoryID === categoryId)).to.equal(
        false
      );
      expect(
        body.some((item: { CategoryContent: Array<{ CategoryContentId: number }> }) =>
          item.CategoryContent?.some((sub) => sub.CategoryContentId === subcategoryId)
        )
      ).to.equal(false);
    });

    cy.request({ url: categoryPath, failOnStatusCode: false })
      .its("status")
      .should("be.oneOf", [200, 404]);
    cy.visit(categoryPath, { failOnStatusCode: false });
    cy.get("h1", { timeout: 15000 }).should("contain.text", "صفحه مورد نظر یافت نشد");
  });
});
