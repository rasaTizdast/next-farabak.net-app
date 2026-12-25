export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type ProductFaqRead = { FAQsId: number; Title: string; Description: string };
type ProductFaqSnapshot = {
  faqs: Array<{
    FAQsId: number;
    ProductId: number | null;
    Title: string | null;
    Description: string | null;
    Available: boolean | null;
  }>;
};

let categoryId = 0;
let ownProductId = 0;
let foreignProductId = 0;

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.intercept("POST", "/api/auth/login").as("faqIntegrityAdminLogin");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@faqIntegrityAdminLogin", { log: false }).its("response.statusCode").should("eq", 200);
  });
}

describe("admin product FAQ integrity", () => {
  beforeEach(() => {
    categoryId = 0;
    ownProductId = 0;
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
    if (ownProductId > 0) {
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${ownProductId}`,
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

  it("preserves a failed FAQ replacement, retries, and deletes the final FAQ only for its product", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2efaqintegritycategory${suffix}`;
    const subcategorySlug = `e2efaqintegritysubcategory${suffix}`;
    const ownProductSlug = `e2efaqintegrityown${suffix}`;
    const foreignProductSlug = `e2efaqintegrityforeign${suffix}`;
    const categoryName = `دسته یکپارچگی سوالات ${suffix}`;
    const subcategoryName = `زیردسته یکپارچگی سوالات ${suffix}`;
    const ownProductType = `محصول سوالات اصلی ${suffix}`;
    const foreignProductType = `محصول سوالات دوم ${suffix}`;
    const ownQuestion = `سوال اولیه ${suffix}`;
    const ownAnswer = `پاسخ اولیه ${suffix}`;
    const foreignQuestion = `سوال محصول دوم ${suffix}`;
    const foreignAnswer = `پاسخ محصول دوم ${suffix}`;
    const replacementQuestion = `سوال جایگزین ${suffix}`;
    const replacementAnswer = `پاسخ جایگزین ${suffix}`;
    let subcategoryId = 0;
    let ownFaqId = 0;
    let foreignFaqId = 0;
    let injectDatabaseFailure = true;

    const readIntegritySnapshot = () =>
      cy.task<ProductFaqSnapshot>("admin:product-faq-integrity-snapshot", {
        products: [
          { id: ownProductId, slug: ownProductSlug },
          { id: foreignProductId, slug: foreignProductSlug },
        ],
      });

    const assertFaqState = (
      stage: string,
      getOwnFaqs: () => ProductFaqRead[],
      getForeignFaqs: () => ProductFaqRead[]
    ) =>
      cy.then(() => {
        const ownFaqs = getOwnFaqs();
        const foreignFaqs = getForeignFaqs();
        let apiOwnFaqs: ProductFaqRead[] = [];
        let apiForeignFaqs: ProductFaqRead[] = [];
        return cy
          .request<ProductFaqRead[]>(`/api/faqs/product/${ownProductId}`)
          .then(({ status, body }) => {
            expect(status, `${stage}: own FAQ API read`).to.equal(200);
            apiOwnFaqs = body;
          })
          .then(() => cy.request<ProductFaqRead[]>(`/api/faqs/product/${foreignProductId}`))
          .then(({ status, body }) => {
            expect(status, `${stage}: second product FAQ API read`).to.equal(200);
            apiForeignFaqs = body;
          })
          .then(() => readIntegritySnapshot())
          .then(({ faqs }) => {
            const expectedDatabaseFaqs = [
              ...ownFaqs.map((faq) => ({
                ...faq,
                ProductId: ownProductId,
                Available: true,
              })),
              ...foreignFaqs.map((faq) => ({
                ...faq,
                ProductId: foreignProductId,
                Available: true,
              })),
            ];
            expect({ apiOwnFaqs, apiForeignFaqs, databaseFaqs: faqs }, stage).to.deep.equal({
              apiOwnFaqs: ownFaqs,
              apiForeignFaqs: foreignFaqs,
              databaseFaqs: expectedDatabaseFaqs,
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
          seoKeywords: [`faqintegrity${suffix}`],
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
            seoKeywords: [`faqintegritysub${suffix}`],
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
          Description: `faq-integrity-${suffix}`,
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

    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/faqs",
        body: [
          {
            Title: ownQuestion,
            Description: ownAnswer,
            ProductId: ownProductId,
            Available: true,
            FilesAddress: "",
          },
        ],
      })
    )
      .its("status")
      .should("eq", 200);
    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/faqs",
        body: [
          {
            Title: foreignQuestion,
            Description: foreignAnswer,
            ProductId: foreignProductId,
            Available: true,
            FilesAddress: "",
          },
        ],
      })
    )
      .its("status")
      .should("eq", 200);
    cy.then(() => cy.request<ProductFaqRead[]>(`/api/faqs/product/${ownProductId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({ Title: ownQuestion, Description: ownAnswer });
        ownFaqId = body[0].FAQsId;
        expect(ownFaqId).to.be.greaterThan(0);
      }
    );
    cy.then(() => cy.request<ProductFaqRead[]>(`/api/faqs/product/${foreignProductId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({ Title: foreignQuestion, Description: foreignAnswer });
        foreignFaqId = body[0].FAQsId;
        expect(foreignFaqId).to.be.greaterThan(0);
        expect(foreignFaqId).not.to.equal(ownFaqId);
      }
    );

    cy.intercept("PUT", "/api/faqs/product/*", (request) => {
      if (request.url.endsWith(`/api/faqs/product/${ownProductId}`) && injectDatabaseFailure) {
        injectDatabaseFailure = false;
        const faqs = request.body as Array<{ question: string; answer: string }>;
        faqs.push({
          question: "x".repeat(1001),
          answer: "Injected overlong question to force the isolated database write to fail",
        });
        request.body = faqs;
      }
      request.continue();
    }).as("replaceProductFaqs");

    cy.visit("/admin/products");
    cy.contains("td", ownProductType, { timeout: 15000 }).should("be.visible");
    cy.get(`[aria-label="ویرایش ${ownProductType}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] input[aria-label="سوال 1"]')
      .should("have.value", ownQuestion)
      .clear()
      .type(replacementQuestion);
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]')
      .should("have.value", ownAnswer)
      .clear()
      .type(replacementAnswer);
    cy.get('[role="dialog"] button[type="submit"]').click();

    cy.wait("@replaceProductFaqs").then(({ request, response }) => {
      expect(request.url).to.contain(`/api/faqs/product/${ownProductId}`);
      expect(request.body).to.have.length(2);
      expect(request.body[0]).to.deep.equal({
        question: replacementQuestion,
        answer: replacementAnswer,
      });
      expect(request.body[1].question).to.have.length(1001);
      expect(response?.statusCode).to.equal(500);
    });
    cy.get("body").should("contain.text", "فرم باز است");
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').should("have.value", replacementQuestion);
    cy.get('[role="dialog"] textarea[aria-label="پاسخ 1"]').should("have.value", replacementAnswer);
    assertFaqState(
      "after failed replacement",
      () => [{ FAQsId: ownFaqId, Title: ownQuestion, Description: ownAnswer }],
      () => [{ FAQsId: foreignFaqId, Title: foreignQuestion, Description: foreignAnswer }]
    );

    cy.get('[role="dialog"] button[type="submit"]').click();
    cy.wait("@replaceProductFaqs").then(({ request, response }) => {
      expect(request.body).to.deep.equal([
        { question: replacementQuestion, answer: replacementAnswer },
      ]);
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.then(() => cy.request<ProductFaqRead[]>(`/api/faqs/product/${ownProductId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({
          Title: replacementQuestion,
          Description: replacementAnswer,
        });
        ownFaqId = body[0].FAQsId;
        expect(ownFaqId).to.be.greaterThan(0);
      }
    );
    assertFaqState(
      "after successful replacement",
      () => [{ FAQsId: ownFaqId, Title: replacementQuestion, Description: replacementAnswer }],
      () => [{ FAQsId: foreignFaqId, Title: foreignQuestion, Description: foreignAnswer }]
    );

    cy.get(`[aria-label="ویرایش ${ownProductType}"]`).click();
    cy.get('[role="dialog"] #edit-product-title').should("be.visible");
    cy.get('[role="dialog"] input[aria-label="سوال 1"]').should("have.value", replacementQuestion);
    cy.get('[role="dialog"] button[aria-label="حذف سوال"]').click();
    cy.get('[role="dialog"]').should(
      "contain.text",
      "هنوز هیچ سوال متداولی برای این محصول ثبت نشده است"
    );
    cy.get('[role="dialog"] button[type="submit"]').click();
    cy.wait("@replaceProductFaqs").then(({ request, response }) => {
      expect(request.body).to.deep.equal([]);
      expect(response?.statusCode).to.equal(200);
    });
    cy.get('[role="dialog"]').should("not.exist");
    assertFaqState(
      "after removing the final FAQ",
      () => [],
      () => [{ FAQsId: foreignFaqId, Title: foreignQuestion, Description: foreignAnswer }]
    );
    cy.get("@replaceProductFaqs.all").should("have.length", 3);
  });
});
