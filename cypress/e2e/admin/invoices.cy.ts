export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type InvoiceDetail = {
  Invoice_Details: number;
  Invoiceid: number;
  UserId: number;
  ProductId: number;
  quantity: number;
  price: number;
  total_price: number;
};
type InvoiceRow = {
  Invoiceid: number;
  FactorGuid: string;
  Fullname: string;
  Phonenumber: string;
  UserId: number;
  TotalAmount: number;
  Checked: boolean;
  Invoice_Details: InvoiceDetail[];
};

function loginAs(role: "admin" | "public") {
  cy.task<{ username: string; password: string }>("admin:credentials", role, { log: false }).then(
    ({ username, password }) => {
      cy.visit("/auth/login");
      cy.clearCookies({ log: false });
      cy.clearLocalStorage({ log: false });
      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.get('input[name="username"]').type(username, { log: false });
      cy.get('input[name="password"]').type(password, { log: false });
      cy.intercept("POST", "/api/auth/login").as(`${role}Login`);
      cy.get('input[type="submit"]').click();
      cy.wait(`@${role}Login`, { log: false }).its("response.statusCode").should("eq", 200);
      cy.location("pathname", { timeout: 30000 }).should(
        "eq",
        role === "admin" ? "/admin" : "/dashboard"
      );
    }
  );
}

describe("customer invoice proposal", () => {
  const owned = { categoryId: 0, productId: 0, invoiceId: 0 };

  beforeEach(() => {
    owned.categoryId = 0;
    owned.productId = 0;
    owned.invoiceId = 0;

    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (!owned.categoryId) return;
    loginAs("admin");

    cy.then(() => {
      if (!owned.invoiceId) return cy.wrap(null, { log: false });
      return cy.request({
        method: "DELETE",
        url: `/api/admin/invoices?invoiceId=${owned.invoiceId}`,
        failOnStatusCode: false,
      });
    })
      .then(() => {
        if (!owned.productId) return cy.wrap(null, { log: false });
        return cy.request({
          method: "DELETE",
          url: `/api/admin/products/${owned.productId}`,
          failOnStatusCode: false,
        });
      })
      .then(() =>
        cy.request({
          method: "DELETE",
          url: "/api/categories/delete",
          body: { categoryId: owned.categoryId },
          failOnStatusCode: false,
        })
      );
  });

  it("submits the exact customer proposal total and exposes its lines to Admin", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2einvoice${suffix}`;
    const subcategorySlug = `e2einvoicesub${suffix}`;
    const productSlug = `e2einvoiceproduct${suffix}`;
    const categoryName = `دسته فاکتور آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته فاکتور آزمایشی ${suffix}`;
    const productName = `محصول فاکتور آزمایشی ${suffix}`;
    const unitPrice = 10 * 123456 - 2 * 123456;
    const expectedTotal = unitPrice * 2;
    let customerUserId = 0;
    let customerPhone = "";
    let factorGuid = "";

    loginAs("admin");
    cy.request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: categoryName,
          slug: categorySlug,
          available: true,
          seoTitle: `عنوان دسته فاکتور ${suffix}`,
          seoDescription: `شرح دسته فاکتور ${suffix}`,
          seoKeywords: [`invoice${suffix}`],
        },
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      owned.categoryId = body.category.CategoryID;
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
            parentCategoryId: owned.categoryId,
            seoTitle: `عنوان زیردسته فاکتور ${suffix}`,
            seoDescription: `شرح زیردسته فاکتور ${suffix}`,
            seoKeywords: [`invoice-sub${suffix}`],
          },
        },
      })
    )
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: productName,
            Slug: productSlug,
            Description: `invoice-${suffix}`,
            CategoryId: owned.categoryId,
            CategoryContentId: String(body.subcategory.CategoryContentId),
            Available: true,
            Price: "10",
            Discount: "2",
            Name: `شرح محصول فاکتور ${suffix}`,
            SEO_Title: `عنوان محصول فاکتور ${suffix}`,
            SEO_Description: `شرح محصول فاکتور ${suffix}`,
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.productId = body.ProductId;
        return cy.request<{ Price: string; Discount: string; Available: boolean }>({
          url: `/api/products/getProductBySlug/${productSlug}`,
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({ Price: "10", Discount: "2", Available: true });
      });

    loginAs("public");
    cy.request<{ user: { role: string; userId: number } }>({ url: "/api/auth/profile" }).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.user).to.include({ role: "Public" });
        customerUserId = body.user.userId;
      }
    );
    cy.intercept("GET", "/api/exchangeRate").as("exchangeRate");
    cy.intercept("POST", "/api/invoice/save").as("saveInvoiceDraft");
    const productPath = `/products/${categorySlug}/${subcategorySlug}/${productSlug}`;
    cy.request({ url: productPath, failOnStatusCode: false }).then(({ status, body }) => {
      expect(status, `server-rendered product route ${productPath}`).to.equal(200);
      expect(body, `server-rendered product ${productSlug}`).to.contain(productName);
    });
    const browserErrors: string[] = [];
    let browserPath = "";
    let browserTitle = "";
    cy.on("window:before:load", (win) => {
      const originalConsoleError = win.console.error.bind(win.console);
      win.console.error = (...args: unknown[]) => {
        if (browserErrors.length < 10) {
          browserErrors.push(
            args
              .map((value) => {
                if (typeof value !== "object" || value === null) return String(value);
                const error = value as { name?: unknown; message?: unknown; digest?: unknown };
                return [error.name, error.message, error.digest]
                  .filter((part) => part !== undefined)
                  .map(String)
                  .join(": ");
              })
              .join(" ")
              .slice(0, 800)
          );
        }
        originalConsoleError(...args);
      };
    });
    cy.visit(productPath);
    cy.wait("@exchangeRate").its("response.statusCode").should("eq", 200);
    cy.location("pathname").then((pathname) => {
      browserPath = pathname;
    });
    cy.title().then((title) => {
      browserTitle = title;
    });
    cy.get("body").then(($body) => {
      const bodyText = $body.text().replace(/\s+/g, " ").trim();
      expect(
        $body.find("h1#product-dossier-title").length,
        `path=${browserPath}; title=${browserTitle}; body=${bodyText.slice(0, 600)}; console=${browserErrors.join(" | ").slice(0, 1600)}`
      ).to.be.greaterThan(0);
    });
    cy.get("h1#product-dossier-title").should("contain.text", productName);
    cy.contains("button", "افزودن به فاکتور", { timeout: 30000 }).click();
    cy.get('button[title="افزایش تعداد"]').click();
    cy.wait("@saveInvoiceDraft", { timeout: 30000 }).its("response.statusCode").should("eq", 200);

    cy.get('a[href="/dashboard/new-invoice"]').click();
    cy.location("pathname", { timeout: 15000 }).should("eq", "/dashboard/new-invoice");
    cy.contains("h1", "ثبت فاکتور جدید", { timeout: 15000 }).should("be.visible");
    cy.get(`input[aria-label="تعداد ${productName}"]`).should("have.value", "2");
    cy.intercept("POST", "/api/invoice").as("createCustomerInvoice");
    cy.contains("button", "ثبت فاکتور جدید").click();
    cy.wait("@createCustomerInvoice").then(({ request, response }) => {
      expect(request.body).to.include({ TotalAmount: expectedTotal });
      expect(request.body.Products).to.deep.equal([
        {
          ProductId: owned.productId,
          Quantity: 2,
          ProductName: productName,
          Price: 10 * 123456,
          Discount: 2 * 123456,
          minAmount: null,
          maxAmount: null,
        },
      ]);
      expect(response?.statusCode).to.equal(201);
      owned.invoiceId = response?.body.invoice.Invoiceid ?? 0;
      expect(owned.invoiceId).to.be.greaterThan(0);
      expect(response?.body.invoice.TotalAmount).to.equal(expectedTotal);
    });
    cy.get('[role="status"]').should("contain.text", "فاکتور جدید ثبت شد");

    cy.request<InvoiceRow[]>({ url: "/api/invoice" }).then(({ status, body }) => {
      expect(status).to.equal(200);
      const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
      expect(invoice).not.to.equal(undefined);
      expect(invoice?.TotalAmount).to.equal(expectedTotal);
      expect(invoice?.Invoice_Details).to.have.length(2);
      expect(invoice?.Invoice_Details).to.deep.equal([
        {
          Invoice_Details: invoice?.Invoice_Details[0].Invoice_Details,
          Invoiceid: owned.invoiceId,
          UserId: customerUserId,
          ProductId: owned.productId,
          quantity: 1,
          price: unitPrice,
          total_price: unitPrice,
        },
        {
          Invoice_Details: invoice?.Invoice_Details[1].Invoice_Details,
          Invoiceid: owned.invoiceId,
          UserId: customerUserId,
          ProductId: owned.productId,
          quantity: 1,
          price: unitPrice,
          total_price: unitPrice,
        },
      ]);
      factorGuid = invoice?.FactorGuid ?? "";
      customerPhone = invoice?.Phonenumber ?? "";
      expect(factorGuid).to.match(/^FARABAK-/);
      expect(customerPhone).to.match(/^09\d{9}$/);
    });

    loginAs("admin");
    cy.task<number>("admin:user-id", "public").then((publicUserId) => {
      cy.request<InvoiceRow[]>({ url: "/api/admin/invoices" }).then(({ status, body }) => {
        expect(status).to.equal(200);
        const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
        expect(invoice).not.to.equal(undefined);
        expect(invoice?.Fullname).to.match(/^QA public /);
        expect(invoice).to.include({
          UserId: publicUserId,
          TotalAmount: expectedTotal,
        });
        expect(invoice?.FactorGuid).to.equal(factorGuid);
        expect(invoice?.Phonenumber).to.equal(customerPhone);
        expect(invoice?.Invoice_Details).to.have.length(2);
        expect(
          invoice?.Invoice_Details.every((line) => line.ProductId === owned.productId)
        ).to.equal(true);
      });
    });

    cy.then(() => {
      cy.intercept("GET", "/api/admin/invoices").as("loadAdminInvoices");
      cy.visit("/admin/invoices");
      cy.wait("@loadAdminInvoices").its("response.statusCode").should("eq", 200);
      cy.contains("h1", "مدیریت فاکتورها").should("be.visible");
      cy.contains("tr", factorGuid).should("contain.text", "در انتظار بررسی");

      cy.intercept("PATCH", `/api/admin/invoices?id=${owned.invoiceId}`).as("checkInvoice");
      cy.contains("tr", factorGuid).contains("button", "تغییر وضعیت").click();
      cy.get('[role="dialog"] input[name="invoice-status"][value="true"]').check({ force: true });
      cy.get('[role="dialog"]').contains("button", "ذخیره").click();
      cy.wait("@checkInvoice").its("response.statusCode").should("eq", 200);
      cy.contains("tr", factorGuid).should("contain.text", "بررسی شده");
      cy.request<InvoiceRow[]>({ url: "/api/admin/invoices" }).then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.find((row) => row.Invoiceid === owned.invoiceId)?.Checked).to.equal(true);
      });

      cy.contains("tr", factorGuid).contains("button", "تماس با مشتری").click();
      cy.get('[role="dialog"][aria-labelledby="admin-phone-modal-title"]')
        .should("contain.text", customerPhone)
        .find(`a[href="tel:${customerPhone}"]`)
        .should("exist");
      cy.get('[role="dialog"][aria-labelledby="admin-phone-modal-title"]')
        .contains("button", "بستن")
        .click();

      cy.intercept("GET", `/api/products/getProductType/${owned.productId}`).as(
        "loadAdminInvoiceProductName"
      );
      cy.contains("tr", factorGuid).contains("button", "مشاهده فاکتور").click();
      cy.wait("@loadAdminInvoiceProductName").its("response.statusCode").should("eq", 200);
      cy.wait("@loadAdminInvoiceProductName").its("response.statusCode").should("eq", 200);
      cy.get('[role="dialog"][aria-labelledby="admin-invoice-details-title"]', {
        timeout: 15000,
      })
        .should("contain.text", factorGuid)
        .and("contain.text", customerPhone)
        .and("contain.text", productName);
      let printDocument = "";
      cy.window().then((win) => {
        cy.stub(win, "open").callsFake(() => {
          const popup = {
            document: {
              open: () => undefined,
              write: (html: string) => {
                printDocument = html;
              },
              close: () => undefined,
            },
            focus: () => undefined,
          };
          return popup as unknown as Window;
        });
      });
      cy.get('[role="dialog"] .print-button').click();
      cy.then(() => {
        expect(printDocument).to.contain(`<title>فاکتور ${factorGuid}</title>`);
        expect(printDocument).to.contain(productName);
        expect(printDocument).to.contain(customerPhone);
      });
      cy.get('[role="dialog"][aria-labelledby="admin-invoice-details-title"]')
        .contains("button", "بستن")
        .click();

      cy.intercept("DELETE", `/api/admin/invoices?invoiceId=${owned.invoiceId}`).as(
        "deleteInvoice"
      );
      cy.contains("tr", factorGuid).contains("button", "حذف فاکتور").click();
      cy.get('dialog[aria-labelledby="delete-invoice-modal"] input[type="checkbox"]').check();
      cy.get(
        'dialog[aria-labelledby="delete-invoice-modal"] button[aria-label="Delete invoice"]'
      ).click();
      cy.wait("@deleteInvoice").its("response.statusCode").should("eq", 200);
      cy.request({
        url: `/api/admin/invoices/${owned.invoiceId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 404);
      cy.request<InvoiceRow[]>({ url: "/api/admin/invoices" }).then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.some((row) => row.Invoiceid === owned.invoiceId)).to.equal(false);
      });
    });
  });
});
