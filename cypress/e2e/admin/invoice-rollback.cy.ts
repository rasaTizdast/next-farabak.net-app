export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type BranchProductRow = {
  branchproductid: number;
  branchid: number;
  ProductId: number;
  quantity: number;
};
type Warranty = { warrantycode: string } | null;
type InvoiceDetail = {
  Invoice_Details: number;
  ProductId: number;
  quantity: number;
  warranty: Warranty;
};
type AdminInvoice = {
  Invoiceid: number;
  Fullname: string;
  TotalAmount: number;
  Invoice_Details: InvoiceDetail[];
};

function loginAs(role: "admin" | "branchA") {
  return cy
    .task<{ username: string; password: string }>("admin:credentials", role, {
      log: false,
    })
    .then(({ username, password }) => {
      cy.clearCookies({ log: false });
      cy.clearLocalStorage({ log: false });
      return cy
        .request({
          method: "POST",
          url: "/api/auth/login",
          body: { username, password },
          log: false,
          failOnStatusCode: false,
        })
        .then(({ status }) => expect(status).to.equal(200));
    });
}

describe("branch invoice rollback over real HTTP", () => {
  const owned = {
    categoryId: 0,
    productId: 0,
    branchId: 0,
    branchUserId: 0,
    invoiceNames: [] as string[],
    invoiceIds: [] as number[],
  };

  beforeEach(() => {
    owned.categoryId = 0;
    owned.productId = 0;
    owned.branchId = 0;
    owned.branchUserId = 0;
    owned.invoiceNames = [];
    owned.invoiceIds = [];

    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|127\\.0\\.0\\.1)(?::\\d+)?(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (!owned.categoryId && !owned.productId && owned.invoiceNames.length === 0) return;

    return loginAs("admin")
      .then(() =>
        cy.request<AdminInvoice[]>({ url: "/api/admin/invoices", failOnStatusCode: false })
      )
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.be.an("array");
        const invoiceIds = new Set([
          ...owned.invoiceIds,
          ...body
            .filter((invoice) => owned.invoiceNames.includes(invoice.Fullname))
            .map((invoice) => invoice.Invoiceid),
        ]);
        return cy.wrap([...invoiceIds], { log: false }).each((invoiceId) =>
          cy
            .request({
              method: "DELETE",
              url: `/api/admin/invoices?invoiceId=${invoiceId}`,
              failOnStatusCode: false,
            })
            .then(({ status: deleteStatus }) => expect([200, 404]).to.include(deleteStatus))
        );
      })
      .then(() =>
        cy.request<AdminInvoice[]>({ url: "/api/admin/invoices", failOnStatusCode: false })
      )
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(
          body.filter((invoice) => owned.invoiceNames.includes(invoice.Fullname))
        ).to.have.length(0);
      })
      .then(() => {
        if (!owned.branchId || !owned.productId) return cy.wrap(null, { log: false });
        return cy
          .request<BranchProductRow[]>({
            url: `/api/admin/branches/${owned.branchId}/products`,
            failOnStatusCode: false,
          })
          .then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.be.an("array");
            const row = body.find((candidate) => candidate.ProductId === owned.productId);
            if (!row) return cy.wrap(null, { log: false });
            return cy
              .request({
                method: "DELETE",
                url: `/api/admin/branches/${owned.branchId}/products/${owned.productId}`,
                failOnStatusCode: false,
              })
              .then(({ status: deleteStatus }) => expect([200, 404]).to.include(deleteStatus));
          });
      })
      .then(() => {
        if (!owned.productId) return cy.wrap(null, { log: false });
        return cy
          .request({
            method: "DELETE",
            url: `/api/admin/products/${owned.productId}`,
            failOnStatusCode: false,
          })
          .then(({ status }) => expect([200, 404]).to.include(status));
      })
      .then(() => {
        if (!owned.categoryId) return cy.wrap(null, { log: false });
        return cy
          .request({
            method: "DELETE",
            url: "/api/categories/delete",
            body: { categoryId: owned.categoryId },
            failOnStatusCode: false,
          })
          .then(({ status }) => expect([200, 404]).to.include(status));
      });
  });

  it("rolls back the invoice, earlier warranty, and stock when a later warranty code conflicts", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2einvrollback${suffix}`;
    const subcategorySlug = `e2einvrollbacksub${suffix}`;
    const productSlug = `e2einvrollbackproduct${suffix}`;
    const productName = `محصول بازگشت فاکتور ${suffix}`;
    const existingCode = `QA-ROLLBACK-DUP-${suffix}`;
    const attemptedCode = `QA-ROLLBACK-FIRST-${suffix}`;
    const baselineName = `QA rollback baseline ${suffix}`;
    const failedName = `QA rollback failed ${suffix}`;
    const startdate = new Date().toISOString();
    const expirydate = "2030-01-01T00:00:00.000Z";
    owned.invoiceNames = [baselineName, failedName];

    loginAs("admin");
    cy.task<number>("admin:branch-id", "branchA")
      .then((branchId) => {
        owned.branchId = branchId;
        return cy.task<number>("admin:user-id", "branchA").then((userId) => {
          owned.branchUserId = userId;
          return userId;
        });
      })
      .then((branchUserId) =>
        cy
          .request<CategoryCreated>({
            method: "POST",
            url: "/api/categories/createCategory",
            body: {
              type: "Category",
              data: {
                name: `دسته بازگشت فاکتور ${suffix}`,
                slug: categorySlug,
                available: true,
                seoTitle: `عنوان بازگشت فاکتور ${suffix}`,
                seoDescription: `شرح بازگشت فاکتور ${suffix}`,
                seoKeywords: [`invoice-rollback-${suffix}`],
              },
            },
          })
          .then(({ status, body }) => {
            expect(status).to.equal(201);
            owned.categoryId = body.category.CategoryID;
            return cy
              .request<SubcategoryCreated>({
                method: "POST",
                url: "/api/categories/createSubcategory",
                body: {
                  type: "Subcategory",
                  data: {
                    name: `زیردسته بازگشت فاکتور ${suffix}`,
                    slug: subcategorySlug,
                    available: true,
                    parentCategoryId: owned.categoryId,
                    seoTitle: `عنوان زیردسته ${suffix}`,
                    seoDescription: `شرح زیردسته ${suffix}`,
                    seoKeywords: [`invoice-rollback-sub-${suffix}`],
                  },
                },
              })
              .then(({ status: subcategoryStatus, body: subcategoryBody }) => {
                expect(subcategoryStatus).to.equal(200);
                return cy
                  .request<ProductCreated>({
                    method: "POST",
                    url: "/api/admin/products/createNewProduct",
                    body: {
                      Type: productName,
                      Slug: productSlug,
                      Description: `rollback-${suffix}`,
                      CategoryId: owned.categoryId,
                      CategoryContentId: String(subcategoryBody.subcategory.CategoryContentId),
                      Available: true,
                      Price: "10",
                      Discount: "0",
                      Name: `شرح محصول بازگشت ${suffix}`,
                      SEO_Title: `عنوان محصول ${suffix}`,
                      SEO_Description: `شرح محصول ${suffix}`,
                    },
                  })
                  .then(({ status: productStatus, body: productBody }) => {
                    expect(productStatus).to.equal(201);
                    owned.productId = productBody.ProductId;
                    return cy
                      .request<BranchProductRow>({
                        method: "POST",
                        url: `/api/admin/branches/${owned.branchId}/products`,
                        body: { productId: owned.productId, quantity: 5 },
                      })
                      .then(({ status: stockStatus, body: stockBody }) => {
                        expect(stockStatus).to.equal(201);
                        expect(stockBody).to.include({ ProductId: owned.productId, quantity: 5 });
                        return branchUserId;
                      });
                  });
              });
          })
      )
      .then((branchUserId) =>
        loginAs("branchA").then(() =>
          cy.request({
            method: "POST",
            url: "/api/admin/invoices",
            body: {
              branchId: owned.branchId,
              invoiceData: {
                Fullname: baselineName,
                Phonenumber: "09123456789",
                TotalAmount: 10,
                Date: startdate,
                UserId: branchUserId,
                products: [
                  {
                    ProductId: owned.productId,
                    quantity: 1,
                    price: 10,
                    total_price: 10,
                    warranty: {
                      hasWarranty: true,
                      warrantycode: existingCode,
                      startdate,
                      expirydate,
                    },
                  },
                ],
              },
            },
          })
        )
      )
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        expect(body.invoice.Invoiceid).to.be.greaterThan(0);
        owned.invoiceIds.push(body.invoice.Invoiceid);
        return cy.request<BranchProductRow[]>(`/api/admin/branches/${owned.branchId}/products`);
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.find((row) => row.ProductId === owned.productId)?.quantity).to.equal(4);

        return cy.request({
          method: "POST",
          url: "/api/admin/invoices",
          body: {
            branchId: owned.branchId,
            invoiceData: {
              Fullname: failedName,
              Phonenumber: "09123456789",
              TotalAmount: 20,
              Date: startdate,
              UserId: owned.branchUserId,
              products: [
                {
                  ProductId: owned.productId,
                  quantity: 1,
                  price: 10,
                  total_price: 10,
                  warranty: {
                    hasWarranty: true,
                    warrantycode: attemptedCode,
                    startdate,
                    expirydate,
                  },
                },
                {
                  ProductId: owned.productId,
                  quantity: 1,
                  price: 10,
                  total_price: 10,
                  warranty: {
                    hasWarranty: true,
                    warrantycode: existingCode,
                    startdate,
                    expirydate,
                  },
                },
              ],
            },
          },
          failOnStatusCode: false,
        });
      })
      .then(({ status }) => {
        expect(status).to.equal(500);
        return loginAs("admin").then(() =>
          cy.request<AdminInvoice[]>({ url: "/api/admin/invoices" })
        );
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        const testInvoices = body.filter((invoice) =>
          owned.invoiceNames.includes(invoice.Fullname)
        );
        expect(testInvoices).to.have.length(1);
        expect(testInvoices[0]).to.include({ Fullname: baselineName, TotalAmount: 10 });
        expect(testInvoices[0].Invoice_Details).to.have.length(1);
        expect(testInvoices[0].Invoice_Details[0]).to.include({
          ProductId: owned.productId,
          quantity: 1,
        });
        expect(testInvoices[0].Invoice_Details[0].warranty?.warrantycode).to.equal(existingCode);
        expect(
          body.some((invoice) =>
            invoice.Invoice_Details.some(
              (detail) => detail.warranty?.warrantycode === attemptedCode
            )
          )
        ).to.equal(false);

        return cy.request<BranchProductRow[]>(`/api/admin/branches/${owned.branchId}/products`);
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        const row = body.find((candidate) => candidate.ProductId === owned.productId);
        expect(row).to.include({ ProductId: owned.productId, quantity: 4 });
      });
  });

  it("allows only one concurrent sale of the final branch unit over HTTP", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2einvrace${suffix}`;
    const subcategorySlug = `e2einvracesub${suffix}`;
    const productSlug = `e2einvraceproduct${suffix}`;
    const productName = `محصول رقابت فاکتور ${suffix}`;
    const buyerNames = [`QA race buyer A ${suffix}`, `QA race buyer B ${suffix}`];
    const date = new Date().toISOString();
    owned.invoiceNames = buyerNames;

    loginAs("admin");
    cy.task<number>("admin:branch-id", "branchA")
      .then((branchId) => {
        owned.branchId = branchId;
        return cy.task<number>("admin:user-id", "branchA").then((userId) => {
          owned.branchUserId = userId;
          return userId;
        });
      })
      .then(() =>
        cy
          .request<CategoryCreated>({
            method: "POST",
            url: "/api/categories/createCategory",
            body: {
              type: "Category",
              data: {
                name: `دسته رقابت فاکتور ${suffix}`,
                slug: categorySlug,
                available: true,
                seoTitle: `عنوان رقابت ${suffix}`,
                seoDescription: `شرح رقابت ${suffix}`,
                seoKeywords: [`invoice-race-${suffix}`],
              },
            },
          })
          .then(({ status, body }) => {
            expect(status).to.equal(201);
            owned.categoryId = body.category.CategoryID;
            return cy
              .request<SubcategoryCreated>({
                method: "POST",
                url: "/api/categories/createSubcategory",
                body: {
                  type: "Subcategory",
                  data: {
                    name: `زیردسته رقابت ${suffix}`,
                    slug: subcategorySlug,
                    available: true,
                    parentCategoryId: owned.categoryId,
                    seoTitle: `عنوان زیردسته رقابت ${suffix}`,
                    seoDescription: `شرح زیردسته رقابت ${suffix}`,
                    seoKeywords: [`invoice-race-sub-${suffix}`],
                  },
                },
              })
              .then(({ status: subcategoryStatus, body: subcategoryBody }) => {
                expect(subcategoryStatus).to.equal(200);
                return cy
                  .request<ProductCreated>({
                    method: "POST",
                    url: "/api/admin/products/createNewProduct",
                    body: {
                      Type: productName,
                      Slug: productSlug,
                      Description: `race-${suffix}`,
                      CategoryId: owned.categoryId,
                      CategoryContentId: String(subcategoryBody.subcategory.CategoryContentId),
                      Available: true,
                      Price: "10",
                      Discount: "0",
                      Name: `شرح محصول رقابت ${suffix}`,
                      SEO_Title: `عنوان محصول رقابت ${suffix}`,
                      SEO_Description: `شرح محصول رقابت ${suffix}`,
                    },
                  })
                  .then(({ status: productStatus, body: productBody }) => {
                    expect(productStatus).to.equal(201);
                    owned.productId = productBody.ProductId;
                    return cy
                      .request<BranchProductRow>({
                        method: "POST",
                        url: `/api/admin/branches/${owned.branchId}/products`,
                        body: { productId: owned.productId, quantity: 1 },
                      })
                      .then(({ status: stockStatus, body: stockBody }) => {
                        expect(stockStatus).to.equal(201);
                        expect(stockBody).to.include({ ProductId: owned.productId, quantity: 1 });
                        return stockBody.branchproductid;
                      });
                  });
              });
          })
      )
      .then((branchProductId) =>
        loginAs("branchA")
          .then(() => {
            cy.visit("/");
            return cy.window().then((win) => {
              const sendSale = (Fullname: string) =>
                win
                  .fetch("/api/admin/invoices", {
                    method: "POST",
                    credentials: "include",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      branchId: owned.branchId,
                      invoiceData: {
                        Fullname,
                        Phonenumber: "09123456789",
                        TotalAmount: 10,
                        Date: date,
                        UserId: owned.branchUserId,
                        products: [
                          {
                            ProductId: owned.productId,
                            quantity: 1,
                            price: 10,
                            total_price: 10,
                          },
                        ],
                      },
                    }),
                  })
                  .then(async (response) => ({
                    status: response.status,
                    body: await response.json(),
                  }));

              return Promise.all(buyerNames.map(sendSale));
            });
          })
          .then((responses) => {
            expect(responses.map(({ status }) => status).sort()).to.deep.equal([201, 409]);
            const accepted = responses.find(({ status }) => status === 201);
            expect(accepted).not.to.equal(undefined);
            expect(accepted?.body.invoice.Invoiceid).to.be.greaterThan(0);
            owned.invoiceIds.push(accepted!.body.invoice.Invoiceid as number);
            return {
              branchProductId,
              acceptedName: accepted?.body.invoice.Fullname as string,
            };
          })
      )
      .then(({ branchProductId, acceptedName }) =>
        loginAs("admin").then(() =>
          cy.request<AdminInvoice[]>({ url: "/api/admin/invoices" }).then(({ status, body }) => {
            expect(status).to.equal(200);
            const testInvoices = body.filter((invoice) => buyerNames.includes(invoice.Fullname));
            expect(testInvoices).to.have.length(1);
            expect(testInvoices[0]).to.include({ Fullname: acceptedName, TotalAmount: 10 });
            expect(testInvoices[0].Invoice_Details).to.have.length(1);
            expect(testInvoices[0].Invoice_Details[0]).to.include({
              ProductId: owned.productId,
              quantity: 1,
            });
            return cy
              .request<BranchProductRow[]>(`/api/admin/branches/${owned.branchId}/products`)
              .then(({ status: stockStatus, body: stockRows }) => {
                expect(stockStatus).to.equal(200);
                const row = stockRows.find((candidate) => candidate.ProductId === owned.productId);
                expect(row).to.include({
                  branchproductid: branchProductId,
                  ProductId: owned.productId,
                  quantity: 0,
                });
              });
          })
        )
      );
  });
});
