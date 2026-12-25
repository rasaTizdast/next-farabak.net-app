export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type ProductSpecRead = { ProductSpecsId: number; Title: string; Description: string };
type ProductSpecIntegritySnapshot = {
  specs: Array<{
    ProductSpecsId: number;
    ProductId: number | null;
    Title: string | null;
    Description: string | null;
    Available: boolean | null;
  }>;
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
    cy.intercept("POST", "/api/auth/login").as("productSpecsAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@productSpecsAdminLogin", { log: false }).its("response.statusCode").should("eq", 200);
  });
}

describe("admin product specification recovery", () => {
  let categoryId = 0;
  let productId = 0;
  let foreignProductId = 0;

  beforeEach(() => {
    categoryId = 0;
    productId = 0;
    foreignProductId = 0;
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

  it("retains edited specifications after a failed save and persists them on retry", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2espec${suffix}`;
    const subcategorySlug = `e2especsub${suffix}`;
    const productSlug = `e2especproduct${suffix}`;
    const categoryName = `دسته مشخصات آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته مشخصات آزمایشی ${suffix}`;
    const productName = `محصول مشخصات آزمایشی ${suffix}`;
    const updatedProductName = `محصول ویرایش‌شده مشخصات ${suffix}`;
    const updatedProductDescription = `شرح ویرایش‌شده مشخصات ${suffix}`;
    const initialTitle = `عنوان مشخصه اولیه ${suffix}`;
    const initialDescription = `توضیح مشخصه اولیه ${suffix}`;
    const updatedTitle = `عنوان مشخصه ویرایش‌شده ${suffix}`;
    const updatedDescription = `توضیح مشخصه ویرایش‌شده ${suffix}`;
    let subcategoryId = 0;
    let initialSpecId = 0;
    let failFirstSpecUpdate = true;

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
          seoKeywords: [`spec${suffix}`],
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
            seoKeywords: [`spec-sub${suffix}`],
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
          Description: `product-${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: `شرح اولیه ${productName}`,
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
        url: "/api/specs/update",
        body: {
          productId,
          specs: [
            {
              ProductSpecsId: 0,
              Name: productName,
              Title: initialTitle,
              Description: initialDescription,
              Available: true,
            },
          ],
        },
      })
    ).then(({ status }) => {
      expect(status).to.equal(200);
    });
    cy.then(() => cy.request<ProductSpecRead[]>(`/api/specs/${productId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({ Title: initialTitle, Description: initialDescription });
        initialSpecId = body[0].ProductSpecsId;
        expect(initialSpecId).to.be.greaterThan(0);
      }
    );

    cy.intercept("PATCH", "/api/admin/products/**").as("saveSpecsProduct");
    cy.intercept("PUT", `/api/faqs/product/${productId}`).as("saveSpecsFaqs");
    cy.intercept("POST", "/api/specs/update", (request) => {
      if (request.body.productId === productId && failFirstSpecUpdate) {
        failFirstSpecUpdate = false;
        request.reply({
          statusCode: 503,
          body: { error: "Injected test-only product specification update failure" },
        });
        return;
      }
      request.continue();
    }).as("saveProductSpecs");

    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] button[type="submit"]', { timeout: 15000 }).should("be.enabled");
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]')
      .first()
      .should("have.value", initialTitle)
      .clear()
      .type(updatedTitle)
      .should("have.value", updatedTitle);
    cy.get('[role="dialog"] input[aria-label="توضیحات مشخصات"]')
      .first()
      .clear()
      .type(updatedDescription)
      .should("have.value", updatedDescription);
    cy.get('[role="dialog"] input[name="Type"]').clear().type(updatedProductName);
    cy.get('[role="dialog"] input[name="Name"]').clear().type(updatedProductDescription);
    cy.get('[role="dialog"] button[type="submit"]').click();

    cy.wait("@saveSpecsProduct").then(({ request, response }) => {
      expect(request.url).to.match(new RegExp(`/api/admin/products/${productId}$`));
      expect(request.body).to.include({
        Type: updatedProductName,
        Name: updatedProductDescription,
      });
      expect(response?.statusCode).to.equal(200);
    });
    cy.wait("@saveProductSpecs").then(({ request, response }) => {
      expect(request.body.productId).to.equal(productId);
      expect(request.body.specs).to.have.length(1);
      expect(request.body.specs[0]).to.include({
        ProductSpecsId: initialSpecId,
        Title: updatedTitle,
        Description: updatedDescription,
        ProductId: productId,
        Available: true,
      });
      expect(response?.statusCode).to.equal(503);
    });
    cy.get("@saveProductSpecs.all").should("have.length", 1);
    cy.get("body").should("contain.text", "ممکن است بخشی از تغییرات قبلاً ذخیره شده باشد");
    cy.get('[role="dialog"] input[name="Type"]').should("have.value", updatedProductName);
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]')
      .first()
      .should("have.value", updatedTitle);
    cy.get('[role="dialog"] input[aria-label="توضیحات مشخصات"]')
      .first()
      .should("have.value", updatedDescription);
    cy.get('[role="dialog"] button[type="submit"]').should("be.enabled");

    cy.request(`/api/products/getProductBySlug/${productSlug}`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include({
        ProductId: productId,
        Type: updatedProductName,
        Name: updatedProductDescription,
      });
    });
    cy.then(() => cy.request<ProductSpecRead[]>(`/api/specs/${productId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({ Title: initialTitle, Description: initialDescription });
      }
    );

    cy.get('[role="dialog"] button[type="submit"]').click();
    cy.wait("@saveSpecsProduct").its("response.statusCode").should("eq", 200);
    cy.wait("@saveProductSpecs").then(({ request, response }) => {
      expect(request.body.specs[0]).to.include({
        Title: updatedTitle,
        Description: updatedDescription,
      });
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.request(`/api/products/getProductBySlug/${productSlug}`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include({
        ProductId: productId,
        Type: updatedProductName,
        Name: updatedProductDescription,
      });
    });
    cy.then(() => cy.request<ProductSpecRead[]>(`/api/specs/${productId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({ Title: updatedTitle, Description: updatedDescription });
      }
    );
  });

  it("rejects foreign specification IDs and rolls back a database failure in the edit form", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2especintegrity${suffix}`;
    const subcategorySlug = `e2especintegritysub${suffix}`;
    const ownProductSlug = `e2especintegrityown${suffix}`;
    const foreignProductSlug = `e2especintegrityforeign${suffix}`;
    const categoryName = `دسته یکپارچگی مشخصات ${suffix}`;
    const subcategoryName = `زیردسته یکپارچگی مشخصات ${suffix}`;
    const ownProductType = `محصول مشخصات اصلی ${suffix}`;
    const foreignProductType = `محصول مشخصات دوم ${suffix}`;
    const ownSpecTitle = `عنوان مشخصه اصلی ${suffix}`;
    const ownSpecDescription = `توضیح مشخصه اصلی ${suffix}`;
    const foreignSpecTitle = `عنوان مشخصه محصول دوم ${suffix}`;
    const foreignSpecDescription = `توضیح مشخصه محصول دوم ${suffix}`;
    const editedSpecTitle = `عنوان تغییر یافته ${suffix}`;
    let subcategoryId = 0;
    let ownSpecId = 0;
    let foreignSpecId = 0;
    let saveMode: "foreign-id" | "database-error" = "foreign-id";
    const readIntegritySnapshot = () =>
      cy.task<ProductSpecIntegritySnapshot>("admin:product-spec-integrity-snapshot", {
        products: [
          { id: productId, slug: ownProductSlug },
          { id: foreignProductId, slug: foreignProductSlug },
        ],
      });
    const expectedIntegritySpecs = () => [
      {
        ProductSpecsId: ownSpecId,
        ProductId: productId,
        Title: ownSpecTitle,
        Description: ownSpecDescription,
        Available: true,
      },
      {
        ProductSpecsId: foreignSpecId,
        ProductId: foreignProductId,
        Title: foreignSpecTitle,
        Description: foreignSpecDescription,
        Available: true,
      },
    ];
    const assertUnchangedSpecs = (stage: string) =>
      cy.then(() => {
        let apiOwnSpecs: ProductSpecRead[] = [];
        let apiForeignSpecs: ProductSpecRead[] = [];
        return cy
          .request<ProductSpecRead[]>(`/api/specs/${productId}`)
          .then(({ status, body }) => {
            expect(status, `${stage}: own product specification read`).to.equal(200);
            apiOwnSpecs = body;
          })
          .then(() => cy.request<ProductSpecRead[]>(`/api/specs/${foreignProductId}`))
          .then(({ status, body }) => {
            expect(status, `${stage}: second product specification read`).to.equal(200);
            apiForeignSpecs = body;
          })
          .then(() => readIntegritySnapshot())
          .then(({ specs }) => {
            expect({ apiOwnSpecs, apiForeignSpecs, databaseSpecs: specs }, stage).to.deep.equal({
              apiOwnSpecs: [
                {
                  ProductSpecsId: ownSpecId,
                  Title: ownSpecTitle,
                  Description: ownSpecDescription,
                },
              ],
              apiForeignSpecs: [
                {
                  ProductSpecsId: foreignSpecId,
                  Title: foreignSpecTitle,
                  Description: foreignSpecDescription,
                },
              ],
              databaseSpecs: expectedIntegritySpecs(),
            });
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
          seoKeywords: [`specintegrity${suffix}`],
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
            seoKeywords: [`specintegritysub${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
    });

    const createProduct = (type: string, slug: string) =>
      cy.request<ProductCreated>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: type,
          Slug: slug,
          Description: `spec-integrity-${suffix}`,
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

    cy.then(() => createProduct(ownProductType, ownProductSlug)).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });
    cy.then(() => createProduct(foreignProductType, foreignProductSlug)).then(
      ({ status, body }) => {
        expect(status).to.equal(201);
        foreignProductId = body.ProductId;
        expect(foreignProductId).to.be.greaterThan(0);
        expect(foreignProductId).not.to.equal(productId);
      }
    );

    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/specs/update",
        body: {
          productId,
          specs: [
            {
              ProductSpecsId: 0,
              Name: ownProductType,
              Title: ownSpecTitle,
              Description: ownSpecDescription,
              Available: true,
            },
          ],
        },
      })
    )
      .its("status")
      .should("eq", 200);
    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/specs/update",
        body: {
          productId: foreignProductId,
          specs: [
            {
              ProductSpecsId: 0,
              Name: foreignProductType,
              Title: foreignSpecTitle,
              Description: foreignSpecDescription,
              Available: true,
            },
          ],
        },
      })
    )
      .its("status")
      .should("eq", 200);
    cy.then(() => cy.request<ProductSpecRead[]>(`/api/specs/${productId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({ Title: ownSpecTitle, Description: ownSpecDescription });
        ownSpecId = body[0].ProductSpecsId;
        expect(ownSpecId).to.be.greaterThan(0);
      }
    );
    cy.then(() => cy.request<ProductSpecRead[]>(`/api/specs/${foreignProductId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({
          Title: foreignSpecTitle,
          Description: foreignSpecDescription,
        });
        foreignSpecId = body[0].ProductSpecsId;
        expect(foreignSpecId).to.be.greaterThan(0);
        expect(foreignSpecId).not.to.equal(ownSpecId);
      }
    );

    cy.intercept("POST", "/api/specs/update", (request) => {
      const body = request.body as {
        productId: number;
        specs: Array<Record<string, unknown>>;
      };
      if (body.productId !== productId) {
        request.continue();
        return;
      }

      if (saveMode === "foreign-id") {
        body.specs[0].ProductSpecsId = foreignSpecId;
      } else {
        body.specs.push({
          ProductSpecsId: 0,
          Title: "x".repeat(1001),
          Description: "Injected overlong title to force the isolated database write to fail",
        });
      }
      request.body = body;
      request.continue();
    }).as("saveIntegritySpecs");

    cy.visit("/admin/products");
    cy.contains("td", ownProductType, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${ownProductType}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]')
      .first()
      .should("have.value", ownSpecTitle)
      .clear()
      .type(editedSpecTitle);
    cy.get('[role="dialog"] button[type="submit"]').click();

    cy.wait("@saveIntegritySpecs").then(({ request, response }) => {
      expect(request.body.productId).to.equal(productId);
      expect(request.body.specs).to.have.length(1);
      expect(request.body.specs[0]).to.include({
        ProductSpecsId: foreignSpecId,
        Title: editedSpecTitle,
      });
      expect(response?.statusCode).to.equal(400);
    });
    cy.get("body").should("contain.text", "فرم باز است");
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]')
      .first()
      .should("have.value", editedSpecTitle);
    assertUnchangedSpecs("after the foreign specification ID is rejected");

    cy.then(() => {
      saveMode = "database-error";
    });
    cy.get('[role="dialog"] button[type="submit"]').click();
    cy.wait("@saveIntegritySpecs").then(({ request, response }) => {
      expect(request.body.productId).to.equal(productId);
      expect(request.body.specs).to.have.length(2);
      expect(request.body.specs[0]).to.include({
        ProductSpecsId: ownSpecId,
        Title: editedSpecTitle,
      });
      expect(request.body.specs[1].Title).to.be.a("string").and.have.length(1001);
      expect(response?.statusCode).to.equal(500);
    });
    cy.get("body").should("contain.text", "فرم باز است");
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]')
      .first()
      .should("have.value", editedSpecTitle);
    assertUnchangedSpecs("after the database constraint rejects replacement");
  });

  it("retains a new product feature after its save fails and persists it on retry", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2efeature${suffix}`;
    const subcategorySlug = `e2efeaturesub${suffix}`;
    const productSlug = `e2efeatureproduct${suffix}`;
    const categoryName = `دسته ویژگی آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته ویژگی آزمایشی ${suffix}`;
    const productName = `محصول ویژگی آزمایشی ${suffix}`;
    const updatedProductName = `محصول ویرایش‌شده ویژگی ${suffix}`;
    const updatedProductDescription = `شرح ویرایش‌شده ویژگی ${suffix}`;
    const feature = `ویژگی ویرایش‌شده ${suffix}`;
    let subcategoryId = 0;
    let failFirstFeatureUpdate = true;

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
          seoKeywords: [`feature${suffix}`],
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
            seoKeywords: [`feature-sub${suffix}`],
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
          Description: `feature-${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: `شرح اولیه ${productName}`,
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
        url: `/api/productOverview/getProductOverview/${productId}`,
        failOnStatusCode: false,
      })
    )
      .its("status")
      .should("eq", 404);

    cy.intercept("PATCH", "/api/admin/products/**").as("saveFeatureProduct");
    cy.intercept("POST", "/api/productOverview", (request) => {
      if (request.body.ProductId === productId && failFirstFeatureUpdate) {
        failFirstFeatureUpdate = false;
        request.reply({
          statusCode: 503,
          body: { error: "Injected test-only product feature update failure" },
        });
        return;
      }
      request.continue();
    }).as("saveProductFeature");

    cy.visit("/admin/products");
    cy.contains("td", productName, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${productName}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] button[type="submit"]', { timeout: 15000 }).should("be.enabled");
    cy.contains("button", "افزودن ویژگی جدید").click();
    cy.get('[role="dialog"] input[aria-label="ویژگی 1"]')
      .clear()
      .type(feature)
      .should("have.value", feature);
    cy.get('[role="dialog"] input[name="Type"]').clear().type(updatedProductName);
    cy.get('[role="dialog"] input[name="Name"]').clear().type(updatedProductDescription);
    cy.get('[role="dialog"] button[type="submit"]').click();

    cy.wait("@saveFeatureProduct").then(({ request, response }) => {
      expect(request.url).to.match(new RegExp(`/api/admin/products/${productId}$`));
      expect(request.body).to.include({
        Type: updatedProductName,
        Name: updatedProductDescription,
      });
      expect(response?.statusCode).to.equal(200);
    });
    cy.wait("@saveProductFeature").then(({ request, response }) => {
      expect(request.body.ProductId).to.equal(productId);
      expect(request.body.Features[0]).to.equal(feature);
      expect(response?.statusCode).to.equal(503);
    });
    cy.get("@saveProductFeature.all").should("have.length", 1);
    cy.get("body").should("contain.text", "ممکن است بخشی از تغییرات قبلاً ذخیره شده باشد");
    cy.get('[role="dialog"] input[name="Type"]').should("have.value", updatedProductName);
    cy.get('[role="dialog"] input[aria-label="ویژگی 1"]').should("have.value", feature);
    cy.get('[role="dialog"] button[type="submit"]').should("be.enabled");

    cy.request(`/api/products/getProductBySlug/${productSlug}`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.include({
        ProductId: productId,
        Type: updatedProductName,
        Name: updatedProductDescription,
      });
    });
    cy.then(() =>
      cy.request({
        url: `/api/productOverview/getProductOverview/${productId}`,
        failOnStatusCode: false,
      })
    )
      .its("status")
      .should("eq", 404);

    cy.get('[role="dialog"] button[type="submit"]').click();
    cy.wait("@saveFeatureProduct").its("response.statusCode").should("eq", 200);
    cy.wait("@saveProductFeature").then(({ request, response }) => {
      expect(request.body.ProductId).to.equal(productId);
      expect(request.body.Features[0]).to.equal(feature);
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.then(() => cy.request(`/api/productOverview/getProductOverview/${productId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({ ProductId: productId, Property1: feature });
      }
    );
  });
});
