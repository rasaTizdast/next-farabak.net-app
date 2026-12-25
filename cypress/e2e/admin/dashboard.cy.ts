export {};

type LandingReport = {
  invoiceCount: number;
  productCount: { available: number; unavailable: number };
  invoiceStatusCount: { checked: number; unchecked: number };
};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type ProductRead = {
  ProductId: number;
  Type: string;
  productSlug: string;
  Name: string;
  CategoryId: number;
  CategoryContentId: string;
  Available: boolean;
};
type InvoiceDetail = {
  Invoice_Details: number;
  Invoiceid: number;
  UserId: number;
  ProductId: number;
  quantity: number;
  price: number;
  total_price: number;
};
type AdminInvoice = {
  Invoiceid: number;
  FactorGuid: string;
  Fullname: string;
  Phonenumber: string;
  UserId: number;
  TotalAmount: number;
  Checked: boolean | null;
  Invoice_Details: InvoiceDetail[];
};

let loginAttempt = 0;

function loginAs(role: "admin" | "public") {
  const alias = `dashboardLogin${++loginAttempt}`;
  return cy
    .task<{ username: string; password: string }>("admin:credentials", role, { log: false })
    .then(({ username, password }) => {
      cy.clearCookies({ log: false });
      cy.clearLocalStorage({ log: false });
      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.get('input[name="username"]').type(username, { log: false });
      cy.get('input[name="password"]').type(password, { log: false });
      cy.intercept("POST", "/api/auth/login").as(alias);
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      return cy
        .wait(`@${alias}`, { log: false })
        .then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.body.role).to.equal(role === "admin" ? "Admin" : "Public");
          return cy.getCookie("accessToken", { log: false }).should("exist");
        })
        .then(() => cy.getCookie("refreshToken", { log: false }).should("exist"))
        .then(() =>
          cy
            .location("pathname", { timeout: 15000 })
            .should("eq", role === "admin" ? "/admin" : "/dashboard")
        );
    });
}

function loginAsAdmin() {
  return loginAs("admin");
}

function expectZeroReport(report: LandingReport) {
  expect(report).to.deep.equal({
    invoiceCount: 0,
    productCount: { available: 0, unavailable: 0 },
    invoiceStatusCount: { checked: 0, unchecked: 0 },
  });
}

describe("admin dashboard report", () => {
  const owned = {
    suffix: "",
    categoryId: 0,
    categoryName: "",
    categorySlug: "",
    subcategoryId: 0,
    productId: 0,
    productType: "",
    productName: "",
    productDescription: "",
    productSlug: "",
    customerName: "",
    customerPhone: "",
    customerUserId: 0,
    invoiceId: 0,
    invoiceTotal: 0,
    unitPrice: 0,
  };

  function resetOwnedFixture() {
    Object.assign(owned, {
      suffix: "",
      categoryId: 0,
      categoryName: "",
      categorySlug: "",
      subcategoryId: 0,
      productId: 0,
      productType: "",
      productName: "",
      productDescription: "",
      productSlug: "",
      customerName: "",
      customerPhone: "",
      customerUserId: 0,
      invoiceId: 0,
      invoiceTotal: 0,
      unitPrice: 0,
    });
  }

  function isOwnedInvoice(invoice: AdminInvoice) {
    const detail = invoice.Invoice_Details?.[0];
    return (
      invoice.Fullname === owned.customerName &&
      invoice.Phonenumber === owned.customerPhone &&
      invoice.UserId === owned.customerUserId &&
      Number(invoice.TotalAmount) === owned.invoiceTotal &&
      invoice.Invoice_Details?.length === 1 &&
      detail?.ProductId === owned.productId &&
      detail.quantity === 1 &&
      Number(detail.price) === owned.unitPrice &&
      Number(detail.total_price) === owned.unitPrice
    );
  }

  function cleanupInvoice() {
    if (!owned.customerName || !owned.productId || !owned.customerUserId) {
      return cy.wrap(null, { log: false });
    }

    return cy
      .request<AdminInvoice[]>({ url: "/api/admin/invoices", failOnStatusCode: false })
      .then(({ status, body }) => {
        expect(status, "Admin invoice cleanup read").to.equal(200);
        const matches = body.filter(isOwnedInvoice);
        expect(matches, "exact dashboard invoice ownership").to.have.length.at.most(1);
        const invoice = matches[0];
        if (!invoice) return cy.wrap(null, { log: false });

        owned.invoiceId = invoice.Invoiceid;
        return cy
          .request({
            method: "DELETE",
            url: `/api/admin/invoices?invoiceId=${invoice.Invoiceid}`,
            failOnStatusCode: false,
          })
          .then(({ status: deleteStatus }) => {
            expect([200, 404], "exact dashboard invoice cleanup status").to.include(deleteStatus);
            return cy.request({
              url: `/api/admin/invoices/${invoice.Invoiceid}`,
              failOnStatusCode: false,
            });
          })
          .its("status")
          .should("eq", 404);
      });
  }

  function cleanupProduct() {
    if (!owned.productSlug) return cy.wrap(null, { log: false });

    return cy
      .request<ProductRead>({
        url: `/api/products/getProductBySlug/${owned.productSlug}`,
        failOnStatusCode: false,
      })
      .then(({ status, body }) => {
        if (status === 404) return cy.wrap(null, { log: false });
        expect(status, "exact dashboard product cleanup read").to.equal(200);
        expect(body).to.include({
          Type: owned.productType,
          productSlug: owned.productSlug,
          Name: owned.productName,
          CategoryId: owned.categoryId,
          CategoryContentId: String(owned.subcategoryId),
          Available: true,
        });
        if (owned.productId > 0) {
          expect(body.ProductId, "captured dashboard product ID").to.equal(owned.productId);
        }
        owned.productId = body.ProductId;

        return cy
          .request({
            method: "DELETE",
            url: `/api/admin/products/${body.ProductId}`,
            failOnStatusCode: false,
          })
          .then(({ status: deleteStatus }) => {
            expect([200, 404], "exact dashboard product cleanup status").to.include(deleteStatus);
            return cy.request({
              url: `/api/products/getProductBySlug/${owned.productSlug}`,
              failOnStatusCode: false,
            });
          })
          .its("status")
          .should("eq", 404);
      });
  }

  function cleanupCategory() {
    return cy
      .request<Array<{ CategoryID: number; Name: string; Slug: string }>>({
        url: "/api/categories/getAll",
      })
      .then(({ status, body }) => {
        expect(status, "dashboard category cleanup read").to.equal(200);
        const matches = body.filter(
          (category) => category.Slug === owned.categorySlug && category.Name === owned.categoryName
        );
        expect(matches, "exact dashboard category ownership").to.have.length.at.most(1);
        const category = matches[0];
        if (!category) return cy.wrap(null, { log: false });
        if (owned.categoryId > 0) {
          expect(category.CategoryID, "captured dashboard category ID").to.equal(owned.categoryId);
        }
        owned.categoryId = category.CategoryID;
        return cy
          .request({
            method: "DELETE",
            url: "/api/categories/delete",
            body: { categoryId: category.CategoryID },
            failOnStatusCode: false,
          })
          .then(({ status: deleteStatus }) => {
            expect([200, 404], "exact dashboard category cleanup status").to.include(deleteStatus);
            return cy.request<Array<{ CategoryID: number; Name: string; Slug: string }>>({
              url: "/api/categories/getAll",
            });
          })
          .then(({ status: finalStatus, body: remaining }) => {
            expect(finalStatus, "dashboard category cleanup verification").to.equal(200);
            expect(
              remaining.some(
                (category) =>
                  category.CategoryID === owned.categoryId || category.Slug === owned.categorySlug
              ),
              "exact dashboard category absent after cleanup"
            ).to.equal(false);
            return null;
          });
      });
  }

  function cleanupOwnedFixtures() {
    if (!owned.categoryId && !owned.categorySlug) return;
    return loginAsAdmin()
      .then(() => cleanupInvoice())
      .then(() => cleanupProduct())
      .then(() => cleanupCategory());
  }

  beforeEach(() => {
    loginAttempt = 0;
    resetOwnedFixture();
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => cleanupOwnedFixtures());

  it("matches the empty isolated database totals", () => {
    loginAsAdmin();
    cy.intercept("GET", "/api/admin/report/landingReport").as("landingReport");
    cy.visit("/admin");

    cy.wait("@landingReport").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      expectZeroReport(response?.body as LandingReport);
    });
    cy.get("h1").should("have.text", "داشبورد مدیریت");
    cy.contains("h3", "تعداد فاکتورها").closest(".glass-card").contains("span", "0");
    cy.contains("موجود: 0").should("be.visible");
    cy.contains("ناموجود: 0").should("be.visible");
    cy.contains("تایید شده: 0").should("be.visible");
    cy.contains("تایید نشده: 0").should("be.visible");
    cy.get('[aria-label="وضعیت فاکتورهای تایید شده"] > div').should(
      "have.attr",
      "style",
      "width: 0%;"
    );
    cy.get('[aria-label="وضعیت موجودی محصولات"] > div').should("have.attr", "style", "width: 0%;");
  });

  it("recovers report loading after a failed request", () => {
    let failFirstReport = true;
    let retryRequested = false;
    cy.intercept("GET", "/api/admin/report/landingReport", (request) => {
      if (failFirstReport) {
        failFirstReport = false;
        request.alias = "initialLandingReportFailure";
        request.reply({ statusCode: 503, body: "temporary test failure" });
        return;
      }
      if (retryRequested) request.alias = "landingReportRetry";
      request.continue();
    });
    loginAsAdmin();

    cy.wait("@initialLandingReportFailure").its("response.statusCode").should("eq", 503);
    cy.contains("h1", "خطا در دریافت اطلاعات", { timeout: 15000 }).should("be.visible");
    cy.contains("button", "تلاش مجدد", { timeout: 15000 }).should("be.visible");
    cy.then(() => {
      retryRequested = true;
    });
    cy.contains("button", "تلاش مجدد").click();
    cy.wait("@landingReportRetry").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      expectZeroReport(response?.body as LandingReport);
    });
    cy.contains("button", "تلاش مجدد").should("not.exist");
    cy.contains("موجود: 0").should("be.visible");
    cy.contains("ناموجود: 0").should("be.visible");
  });

  it("renders nonzero report counts from persisted product and invoice rows", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2edashcat${suffix}`;
    const subcategorySlug = `e2edashsub${suffix}`;
    const productSlug = `e2edashproduct${suffix}`;
    const productType = `e2edash-${suffix}`;
    const categoryName = `دسته داشبورد آزمایشی ${suffix}`;
    const productName = `محصول داشبورد آزمایشی ${suffix}`;
    const customerName = `مشتری داشبورد آزمایشی ${suffix}`;
    const customerPhone = `09${[...suffix.slice(0, 9)]
      .map((digit) => String(Number.parseInt(digit, 16) % 10))
      .join("")}`;
    const finalUnitPrice = 8;

    Object.assign(owned, {
      suffix,
      categoryName,
      categorySlug,
      productType,
      productName,
      productDescription: `شرح محصول داشبورد ${suffix}`,
      productSlug,
      customerName,
      customerPhone,
      invoiceTotal: finalUnitPrice,
      unitPrice: finalUnitPrice,
    });

    loginAsAdmin();
    cy.request<LandingReport>({ url: "/api/admin/report/landingReport" }).then(
      ({ status, body }) => {
        expect(status, "empty baseline report status").to.equal(200);
        expectZeroReport(body);
      }
    );

    cy.request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: categoryName,
          slug: categorySlug,
          available: true,
          seoTitle: `عنوان دسته داشبورد ${suffix}`,
          seoDescription: `شرح دسته داشبورد ${suffix}`,
          seoKeywords: [`dashboard${suffix}`],
        },
      },
    })
      .then(({ status, body }) => {
        owned.categoryId = body.category.CategoryID;
        expect(status, "create exact dashboard category").to.equal(201);
        expect(owned.categoryId).to.be.greaterThan(0);
        return cy.request<SubcategoryCreated>({
          method: "POST",
          url: "/api/categories/createSubcategory",
          body: {
            type: "Subcategory",
            data: {
              name: `زیردسته داشبورد آزمایشی ${suffix}`,
              slug: subcategorySlug,
              available: true,
              parentCategoryId: owned.categoryId,
              seoTitle: `عنوان زیردسته داشبورد ${suffix}`,
              seoDescription: `شرح زیردسته داشبورد ${suffix}`,
              seoKeywords: [`dashboardsub${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        owned.subcategoryId = body.subcategory.CategoryContentId;
        expect(status, "create exact dashboard subcategory").to.equal(200);
        expect(owned.subcategoryId).to.be.greaterThan(0);
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: productType,
            Slug: productSlug,
            Description: owned.productDescription,
            CategoryId: owned.categoryId,
            CategoryContentId: String(owned.subcategoryId),
            Available: true,
            Price: "10",
            Discount: "2",
            Name: productName,
            SEO_Title: `عنوان محصول داشبورد ${suffix}`,
            SEO_Description: `شرح محصول داشبورد ${suffix}`,
          },
        });
      })
      .then(({ status, body }) => {
        owned.productId = body.ProductId;
        expect(status, "create exact dashboard product").to.equal(201);
        expect(owned.productId).to.be.greaterThan(0);
        return cy.request<ProductRead>({
          url: `/api/products/getProductBySlug/${productSlug}`,
        });
      })
      .then(({ status, body }) => {
        expect(status, "independent dashboard product read").to.equal(200);
        expect(body).to.include({
          ProductId: owned.productId,
          Type: productType,
          productSlug,
          Name: productName,
          CategoryId: owned.categoryId,
          CategoryContentId: String(owned.subcategoryId),
          Available: true,
        });
        return loginAs("public");
      })
      .then(() =>
        cy.request<{ user: { userId: number; role: string } }>({ url: "/api/auth/profile" })
      )
      .then(({ status, body }) => {
        expect(status, "customer profile before invoice creation").to.equal(200);
        expect(body.user.role, "seeded invoice customer role").to.equal("Public");
        owned.customerUserId = body.user.userId;
        return cy.request<{
          invoice: {
            Invoiceid: number;
            FactorGuid: string;
            UserId: number;
            TotalAmount: number;
            Checked: boolean | null;
          };
          details: InvoiceDetail[];
        }>({
          method: "POST",
          url: "/api/invoice",
          body: {
            Fullname: customerName,
            Phonenumber: customerPhone,
            TotalAmount: finalUnitPrice,
            Products: [
              {
                ProductId: owned.productId,
                Quantity: 1,
                Price: 10,
                Discount: 2,
              },
            ],
          },
        });
      })
      .then(({ status, body }) => {
        owned.invoiceId = body.invoice.Invoiceid;
        expect(status, "create exact customer invoice").to.equal(201);
        expect(body.invoice).to.include({
          UserId: owned.customerUserId,
          TotalAmount: finalUnitPrice,
        });
        expect(body.invoice.FactorGuid).to.match(/^FARABAK-/);
        expect(body.details).to.have.length(1);
        expect(body.details[0]).to.include({
          Invoiceid: owned.invoiceId,
          UserId: owned.customerUserId,
          ProductId: owned.productId,
          quantity: 1,
          price: finalUnitPrice,
          total_price: finalUnitPrice,
        });
        return loginAsAdmin();
      })
      .then(() => cy.request<AdminInvoice[]>({ url: "/api/admin/invoices" }))
      .then(({ status, body }) => {
        expect(status, "independent Admin invoice read").to.equal(200);
        const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
        expect(invoice, "exact dashboard invoice is present").not.to.equal(undefined);
        expect(invoice).to.include({
          Fullname: customerName,
          Phonenumber: customerPhone,
          UserId: owned.customerUserId,
          TotalAmount: finalUnitPrice,
        });
        expect(invoice?.Invoice_Details).to.have.length(1);
        expect(invoice?.Invoice_Details[0]).to.include({
          ProductId: owned.productId,
          quantity: 1,
          price: finalUnitPrice,
          total_price: finalUnitPrice,
        });
        expect(invoice?.Checked ?? false, "new customer invoice is unchecked").to.equal(false);
        return cy.request<LandingReport>({ url: "/api/admin/report/landingReport" });
      })
      .then(({ status, body }) => {
        expect(status, "populated dashboard report status").to.equal(200);
        expect(body).to.deep.equal({
          invoiceCount: 1,
          productCount: { available: 1, unavailable: 0 },
          invoiceStatusCount: { checked: 0, unchecked: 1 },
        });

        cy.intercept("GET", "/api/admin/report/landingReport").as("populatedLandingReport");
        cy.visit("/admin");
        cy.wait("@populatedLandingReport").then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.body as LandingReport).to.deep.equal(body);
        });
        cy.get("h1").should("have.text", "داشبورد مدیریت");
        cy.contains("h3", "تعداد فاکتورها").closest(".glass-card").contains("span", "1");
        cy.contains("موجود: 1").should("be.visible");
        cy.contains("ناموجود: 0").should("be.visible");
        cy.contains("تایید شده: 0").should("be.visible");
        cy.contains("تایید نشده: 1").should("be.visible");
        cy.get('[aria-label="وضعیت فاکتورهای تایید شده"] > div').should(
          "have.attr",
          "style",
          "width: 0%;"
        );
        cy.get('[aria-label="وضعیت موجودی محصولات"] > div').should(
          "have.attr",
          "style",
          "width: 100%;"
        );
        cy.contains('a[href="/admin/products"]', "مشاهده محصولات").should("be.visible");
        cy.contains('a[href="/admin/invoices"]', "مشاهده فاکتورها").should("be.visible");
      });
  });
});
