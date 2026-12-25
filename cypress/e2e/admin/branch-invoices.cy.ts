export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type WarehouseCreated = { warehouseid: number; name: string; location: string | null };
type WarehouseProductRow = {
  warehouseproductid: number;
  ProductId: number;
  quantity: number;
};
type BranchProductRow = {
  branchproductid: number;
  branchid: number;
  ProductId: number;
  quantity: number;
};
type Warranty = {
  warrantyid?: number;
  warrantycode: string;
  startdate: string | null;
  expirydate: string | null;
  status?: "Active" | "Expired" | "Requested";
  branchid?: number | string;
};
type InvoiceDetail = {
  Invoice_Details: number;
  ProductId: number;
  quantity: number;
  price: number;
  total_price: number;
  warranty: Warranty | null;
};
type BranchInvoice = {
  Invoiceid: number;
  FactorGuid: string;
  Fullname: string;
  Phonenumber: string;
  UserId: number;
  TotalAmount: number;
  Checked: boolean;
  details: (InvoiceDetail & { Name: string; Type: string })[];
};
type AdminInvoice = {
  Invoiceid: number;
  FactorGuid: string;
  Fullname: string;
  Phonenumber: string;
  UserId: number;
  TotalAmount: number;
  Checked: boolean;
  Invoice_Details: InvoiceDetail[];
};

function loginAs(role: "admin" | "branchA") {
  const expectedRole = role === "admin" ? "Admin" : "Branch";
  const loginAlias = `login_${role}_${crypto.randomUUID()}`;

  return cy
    .task<{ username: string; password: string }>("admin:credentials", role, { log: false })
    .then(({ username, password }) => {
      cy.clearCookies({ log: false });
      cy.clearLocalStorage({ log: false });
      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.get('input[name="username"]')
        .clear({ log: false })
        .type(username, { log: false })
        .should(($input) => expect($input.val()).to.equal(username));
      cy.get('input[name="password"]')
        .clear({ log: false })
        .type(password, { log: false })
        .should(($input) => expect($input.val()).to.equal(password));
      cy.intercept("POST", "/api/auth/login").as(loginAlias);
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      return cy
        .wait(`@${loginAlias}`, { log: false })
        .then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.body.role).to.equal(expectedRole);
        })
        .then(() => cy.getCookie("accessToken", { log: false }).should("exist"))
        .then(() => cy.request<{ user: { role: string } | null }>({ url: "/api/auth/profile" }))
        .then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.user?.role).to.equal(expectedRole);
        });
    });
}

function loginAsAdminApi() {
  return cy
    .task<{ username: string; password: string }>("admin:credentials", "admin", {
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
        })
        .its("status")
        .should("eq", 200)
        .then(() => undefined);
    });
}

describe("branch invoice wizard", () => {
  const owned = {
    categoryId: 0,
    productId: 0,
    warehouseId: 0,
    warehouseProductId: 0,
    branchId: 0,
    branchProductId: 0,
    branchBId: 0,
    branchBProductId: 0,
    invoiceId: 0,
  };

  beforeEach(() => {
    owned.categoryId = 0;
    owned.productId = 0;
    owned.warehouseId = 0;
    owned.warehouseProductId = 0;
    owned.branchId = 0;
    owned.branchProductId = 0;
    owned.branchBId = 0;
    owned.branchBProductId = 0;
    owned.invoiceId = 0;

    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (!owned.categoryId) return;
    cy.then(() => loginAsAdminApi());

    const removeOwnedInvoice = (): Cypress.Chainable<null> => {
      if (!owned.invoiceId) return cy.wrap(null, { log: false });
      return cy
        .request({
          url: `/api/admin/invoices/${owned.invoiceId}`,
          failOnStatusCode: false,
        })
        .then(({ status: readStatus }) => {
          if (readStatus === 404) return cy.wrap(null, { log: false });
          expect(readStatus, "Admin cleanup read for the exact test invoice").to.equal(200);
          return cy
            .request({
              method: "DELETE",
              url: `/api/admin/invoices?invoiceId=${owned.invoiceId}`,
              failOnStatusCode: false,
            })
            .then(({ status: deleteStatus }) => {
              expect([200, 404]).to.include(deleteStatus);
              return cy.wrap(null, { log: false });
            });
        });
    };

    const removeStockFromBranch = (branchId: number): Cypress.Chainable<null> => {
      if (!branchId || !owned.productId) return cy.wrap(null, { log: false });
      return cy
        .request<BranchProductRow[]>({
          url: `/api/admin/branches/${branchId}/products`,
          failOnStatusCode: false,
        })
        .then(({ status, body }) => {
          expect(status, `Admin cleanup stock read for branch ${branchId}`).to.equal(200);
          expect(body).to.be.an("array");
          const row = body.find(
            (candidate) =>
              candidate.ProductId === owned.productId && candidate.branchid === branchId
          );
          if (!row) return cy.wrap(null, { log: false });
          return cy
            .request({
              method: "DELETE",
              url: `/api/admin/branches/${branchId}/products/${owned.productId}`,
              failOnStatusCode: false,
            })
            .then(({ status: deleteStatus }) => {
              expect(deleteStatus, `Admin cleanup stock deletion for branch ${branchId}`).to.equal(
                200
              );
              return cy.request<BranchProductRow[]>(`/api/admin/branches/${branchId}/products`);
            })
            .then(({ status: readbackStatus, body: rows }) => {
              expect(readbackStatus).to.equal(200);
              expect(
                rows.some(
                  (candidate) =>
                    candidate.ProductId === owned.productId && candidate.branchid === branchId
                )
              ).to.equal(false);
              return null;
            });
        });
    };

    const removeOwnedWarehouseStock = (): Cypress.Chainable<null> => {
      if (!owned.warehouseId || !owned.warehouseProductId) return cy.wrap(null, { log: false });
      return cy
        .request({
          method: "DELETE",
          url: `/api/admin/warehouses/${owned.warehouseId}/products/${owned.warehouseProductId}`,
          failOnStatusCode: false,
        })
        .then(({ status }) => {
          expect([200, 404]).to.include(status);
          return cy.wrap(null, { log: false });
        });
    };

    const removeOwnedWarehouse = (): Cypress.Chainable<null> => {
      if (!owned.warehouseId) return cy.wrap(null, { log: false });
      return cy
        .request({
          method: "DELETE",
          url: `/api/admin/warehouses/${owned.warehouseId}`,
          failOnStatusCode: false,
        })
        .then(({ status }) => {
          expect([200, 404]).to.include(status);
          return cy.wrap(null, { log: false });
        });
    };

    return removeOwnedInvoice()
      .then(() => removeStockFromBranch(owned.branchId))
      .then(() => removeStockFromBranch(owned.branchBId))
      .then(() => removeOwnedWarehouseStock())
      .then(() => {
        if (!owned.productId) return cy.wrap(null, { log: false });
        return cy
          .request({
            method: "DELETE",
            url: `/api/admin/products/${owned.productId}`,
            failOnStatusCode: false,
          })
          .then(({ status }) => {
            expect([200, 404]).to.include(status);
            return null;
          });
      })
      .then(() => removeOwnedWarehouse())
      .then(() =>
        cy
          .request({
            method: "DELETE",
            url: "/api/categories/delete",
            body: { categoryId: owned.categoryId },
            failOnStatusCode: false,
          })
          .then(({ status }) => {
            expect([200, 404]).to.include(status);
            return null;
          })
      );
  });

  it("persists Branch client-submitted prices and totals through the full sale flow", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ebrinv${suffix}`;
    const subcategorySlug = `e2ebrinvsub${suffix}`;
    const productSlug = `e2ebrinvproduct${suffix}`;
    const categoryName = `دسته فاکتور شعبه آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته فاکتور شعبه آزمایشی ${suffix}`;
    const productName = `محصول فاکتور شعبه آزمایشی ${suffix}`;
    const customerName = `QA branch buyer ${suffix}`;
    const customerPhone = "09123456789";
    const quantity = 2;
    const unitPrice = 8 * 123456;
    const expectedTotal = unitPrice * quantity;
    const clientSubmittedLinePrice = 543_211;
    const clientSubmittedLineTotal = 543_211;
    const clientSubmittedInvoiceTotal = 7_654_321;
    let branchUserId = 0;
    let branchBQuantityBefore = 0;
    let factorGuid = "";
    let generatedWarrantyCodes: string[] = [];

    cy.then(() => loginAs("admin"));
    cy.task<number>("admin:branch-id", "branchA")
      .then((branchId) => {
        owned.branchId = branchId;
        return cy.task<number>("admin:user-id", "branchA");
      })
      .then((userId) => {
        branchUserId = userId;
        return cy.request<CategoryCreated>({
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
              seoKeywords: [`branch-invoice-${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.categoryId = body.category.CategoryID;
        return cy.request<SubcategoryCreated>({
          method: "POST",
          url: "/api/categories/createSubcategory",
          body: {
            type: "Subcategory",
            data: {
              name: subcategoryName,
              slug: subcategorySlug,
              available: true,
              parentCategoryId: owned.categoryId,
              seoTitle: `عنوان زیردسته ${suffix}`,
              seoDescription: `شرح زیردسته ${suffix}`,
              seoKeywords: [`branch-invoice-sub-${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: productName,
            Slug: productSlug,
            Description: `branch-invoice-${suffix}`,
            CategoryId: owned.categoryId,
            CategoryContentId: String(body.subcategory.CategoryContentId),
            Available: true,
            Price: "10",
            Discount: "2",
            Name: `شرح محصول ${suffix}`,
            SEO_Title: `عنوان محصول ${suffix}`,
            SEO_Description: `شرح محصول ${suffix}`,
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.productId = body.ProductId;
        return cy.request<WarehouseCreated>({
          method: "POST",
          url: "/api/admin/warehouses",
          body: { name: "انبار یکپارچه آزمایشی " + suffix, location: "QA " + suffix },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.warehouseId = body.warehouseid;
        expect(body).to.include({
          name: "انبار یکپارچه آزمایشی " + suffix,
          location: "QA " + suffix,
        });
        return cy.request<WarehouseProductRow>({
          method: "POST",
          url: "/api/admin/warehouses/" + owned.warehouseId + "/products",
          body: { productId: owned.productId, quantity: 7 },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.warehouseProductId = body.warehouseproductid;
        expect(body).to.include({ ProductId: owned.productId, quantity: 7 });
        return cy.request<BranchProductRow>({
          method: "POST",
          url: "/api/admin/branches/" + owned.branchId + "/products",
          body: { productId: owned.productId, quantity: 5 },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.branchProductId = body.branchproductid;

        return cy.task<number>("admin:branch-id", "branchB").then((branchBId) => {
          owned.branchBId = branchBId;
          return cy.request<BranchProductRow>({
            method: "POST",
            url: `/api/admin/branches/${branchBId}/products`,
            body: { productId: owned.productId, quantity: 11 },
          });
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.branchBProductId = body.branchproductid;
        expect(body).to.include({
          branchid: owned.branchBId,
          ProductId: owned.productId,
          quantity: 11,
        });

        return cy.request<BranchProductRow[]>(`/api/admin/branches/${owned.branchBId}/products`);
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        const siblingStock = body.find((row) => row.ProductId === owned.productId);
        expect(siblingStock).to.include({
          branchproductid: owned.branchBProductId,
          branchid: owned.branchBId,
          ProductId: owned.productId,
          quantity: 11,
        });
        branchBQuantityBefore = siblingStock!.quantity;

        const forgedCustomerName = `QA mismatched invoice owner ${suffix}`;
        return cy.task<number>("admin:user-id", "branchB").then((branchBUserId) => {
          return cy
            .then(() => loginAs("branchA"))
            .then(() =>
              cy.request<BranchProductRow[]>(`/api/admin/branches/${owned.branchId}/products`)
            )
            .then(({ status: stockStatus, body: stockRows }) => {
              expect(stockStatus).to.equal(200);
              expect(
                stockRows.find((row) => row.branchproductid === owned.branchProductId)?.quantity
              ).to.equal(5);
            })
            .then(() =>
              cy.request<{ invoice?: { Invoiceid: number } }>({
                method: "POST",
                url: "/api/admin/invoices",
                failOnStatusCode: false,
                retryOnNetworkFailure: false,
                body: {
                  branchId: owned.branchId,
                  invoiceData: {
                    Fullname: forgedCustomerName,
                    Phonenumber: customerPhone,
                    TotalAmount: unitPrice,
                    Date: new Date().toISOString().slice(0, 10),
                    UserId: branchBUserId,
                    products: [
                      {
                        ProductId: owned.productId,
                        quantity: 1,
                        price: unitPrice,
                        total_price: unitPrice,
                      },
                    ],
                  },
                },
              })
            )
            .then(({ status: createStatus, body }) => {
              if (body.invoice?.Invoiceid) owned.invoiceId = body.invoice.Invoiceid;
              expect(createStatus, "Branch A cannot assign its invoice to Branch B").to.equal(403);
              return cy.request<BranchProductRow[]>(
                `/api/admin/branches/${owned.branchId}/products`
              );
            })
            .then(({ status: stockStatus, body: stockRows }) => {
              expect(stockStatus).to.equal(200);
              expect(
                stockRows.find((row) => row.branchproductid === owned.branchProductId)?.quantity
              ).to.equal(5);
              return cy
                .then(() => loginAs("admin"))
                .then(() =>
                  cy.request<AdminInvoice[]>({
                    url: "/api/admin/invoices",
                    failOnStatusCode: false,
                  })
                );
            })
            .then(({ status: invoiceStatus, body: invoices }) => {
              expect(invoiceStatus).to.equal(200);
              expect(invoices.some((invoice) => invoice.Fullname === forgedCustomerName)).to.equal(
                false
              );
              return cy.then(() => loginAs("branchA"));
            });
        });

        cy.visit("/admin/branches/my");
        cy.contains("h1", "مدیریت شعبه من").should("be.visible");
        cy.get('[role="tab"]').contains("فاکتورها و گارانتی‌ها").click();
        cy.contains("button", "ثبت فاکتور جدید").click();
        cy.get(".invoice-modal").should("be.visible");

        cy.get('input[placeholder="نام و نام خانوادگی خریدار"]').type(customerName);
        cy.get('input[placeholder="مثال: 09123456789"]').type(customerPhone);
        cy.contains(".invoice-modal button", "بعدی").click();

        cy.contains("h3", "محصولات مورد نظر را انتخاب کنید").should("be.visible");
        cy.get('[aria-label="جستجوی محصول"]').type(productName);
        cy.contains(".invoice-modal tr", productName)
          .should("be.visible")
          .within(() => {
            cy.get('input[aria-label="تعداد محصول"]')
              .should("have.value", "")
              .type(String(quantity))
              .should("have.value", String(quantity));
          });

        cy.intercept("POST", "/api/admin/warranty/generate-batch").as("generateWarrantyCodes");
        cy.contains(".invoice-modal button", "بعدی").click();
        cy.wait("@generateWarrantyCodes").then(({ request, response }) =>
          cy.task<string>("admin:branch-code", "branchA").then((branchCode) => {
            expect(response?.statusCode).to.equal(200);
            expect(request.body).to.include({ count: quantity, branchCode });
            generatedWarrantyCodes = response?.body.warrantyCodes;
            expect(generatedWarrantyCodes).to.have.length(quantity);
            expect(new Set(generatedWarrantyCodes).size).to.equal(quantity);
          })
        );

        cy.contains("h3", "تنظیم گارانتی برای محصولات").should("be.visible");
        cy.get("@generateWarrantyCodes.all").should("have.length", 1);
        cy.then(() => {
          cy.get(".ant-table-tbody").should("contain.text", generatedWarrantyCodes[0]);
          cy.get(".ant-table-tbody").should("contain.text", generatedWarrantyCodes[1]);
        });
        cy.contains(".invoice-modal button", "بعدی").click();
        cy.contains("h3", "بررسی نهایی فاکتور").should("be.visible");
        cy.get(".invoice-modal")
          .should("contain.text", customerName)
          .and("contain.text", customerPhone);
        cy.get(".invoice-modal").should("contain.text", "مجموع کل");

        cy.intercept("POST", "/api/admin/invoices", (request) => {
          const invoiceData = request.body.invoiceData as {
            TotalAmount: number;
            products: { price: number; total_price: number }[];
          };
          expect(invoiceData.TotalAmount, "UI quote before client adjustment").to.equal(
            expectedTotal
          );
          invoiceData.TotalAmount = clientSubmittedInvoiceTotal;
          for (const product of invoiceData.products) {
            product.price = clientSubmittedLinePrice;
            product.total_price = clientSubmittedLineTotal;
          }
          request.continue();
        }).as("createBranchInvoice");
        cy.contains(".invoice-modal button", "ثبت فاکتور").click();
        cy.wait("@createBranchInvoice").then(({ request, response }) => {
          expect(response?.statusCode).to.equal(201);
          expect(request.body.branchId).to.equal(owned.branchId);
          expect(request.body.invoiceData).to.include({
            Fullname: customerName,
            Phonenumber: customerPhone,
            UserId: branchUserId,
            TotalAmount: clientSubmittedInvoiceTotal,
            Checked: true,
          });
          const lines = request.body.invoiceData.products as {
            ProductId: number;
            quantity: number;
            price: number;
            total_price: number;
            warranty: Warranty & { hasWarranty: boolean };
          }[];
          expect(lines).to.have.length(quantity);
          expect(lines.every((line) => line.ProductId === owned.productId)).to.equal(true);
          expect(lines.every((line) => line.quantity === 1)).to.equal(true);
          expect(lines.every((line) => line.price === clientSubmittedLinePrice)).to.equal(true);
          expect(lines.every((line) => line.total_price === clientSubmittedLineTotal)).to.equal(
            true
          );
          expect(lines.every((line) => line.warranty?.hasWarranty === true)).to.equal(true);
          expect(lines.map((line) => line.warranty.warrantycode)).to.have.members(
            generatedWarrantyCodes
          );

          owned.invoiceId = response?.body.invoice.Invoiceid;
          expect(owned.invoiceId).to.be.greaterThan(0);
        });

        cy.request<BranchInvoice[]>(`/api/admin/branches/${owned.branchId}/invoices`).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
            expect(invoice).not.to.equal(undefined);
            factorGuid = invoice?.FactorGuid ?? "";
            expect(factorGuid).to.match(/^FARABAK-/);
            expect(invoice).to.include({
              Fullname: customerName,
              Phonenumber: customerPhone,
              UserId: branchUserId,
              TotalAmount: clientSubmittedInvoiceTotal,
              Checked: true,
            });
            expect(invoice?.details).to.have.length(quantity);
            expect(
              invoice?.details.every((detail) => detail.ProductId === owned.productId)
            ).to.equal(true);
            expect(invoice?.details.every((detail) => detail.quantity === 1)).to.equal(true);
            expect(
              invoice?.details.every((detail) => detail.price === clientSubmittedLinePrice)
            ).to.equal(true);
            expect(
              invoice?.details.every((detail) => detail.total_price === clientSubmittedLineTotal)
            ).to.equal(true);
            expect(invoice?.details.map((detail) => detail.warranty?.warrantycode)).to.have.members(
              generatedWarrantyCodes
            );
            expect(
              invoice?.details.every(
                (detail) =>
                  detail.warranty?.startdate &&
                  detail.warranty?.expirydate &&
                  new Date(detail.warranty.expirydate) > new Date(detail.warranty.startdate)
              )
            ).to.equal(true);
          }
        );

        cy.request<{
          invoices: {
            Invoiceid: number | string;
            Fullname: string;
            Phonenumber: string;
            TotalAmount: number | string;
            Invoice_Details: {
              ProductId: number;
              quantity: number;
              price: number;
              total_price: number;
              warranty: { warrantycodes: { code: string }[] } | null;
            }[];
          }[];
        }>({ url: "/api/admin/branches/my/invoices?page=1&limit=10" }).then(({ status, body }) => {
          expect(status).to.equal(200);
          const invoice = body.invoices.find((row) => Number(row.Invoiceid) === owned.invoiceId);
          expect(invoice).to.include({
            Fullname: customerName,
            Phonenumber: customerPhone,
            TotalAmount: clientSubmittedInvoiceTotal,
          });
          expect(invoice?.Invoice_Details).to.have.length(quantity);
          expect(
            invoice?.Invoice_Details.every(
              (detail) =>
                detail.ProductId === owned.productId &&
                detail.quantity === 1 &&
                detail.price === clientSubmittedLinePrice &&
                detail.total_price === clientSubmittedLineTotal
            )
          ).to.equal(true);
          expect(
            invoice?.Invoice_Details.flatMap(
              (detail) => detail.warranty?.warrantycodes.map((item) => item.code) ?? []
            )
          ).to.have.members(generatedWarrantyCodes);
        });
        cy.request<{
          allBranches: {
            branchid: number | string;
            active_count: number;
            expired_count: number;
            requested_count: number;
          }[];
          myBranches: {
            branchid: number | string;
            active_count: number;
            expired_count: number;
            requested_count: number;
          }[];
        }>({ url: "/api/admin/warranty/statistics" }).then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.allBranches).to.deep.equal([]);
          const stats = body.myBranches.find((row) => Number(row.branchid) === owned.branchId);
          expect(stats).to.include({
            active_count: quantity,
            expired_count: 0,
            requested_count: 0,
          });
        });

        cy.then(() => loginAsAdminApi());
        cy.request<{ user: { role: string } }>({ url: "/api/auth/profile" }).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            expect(body.user.role).to.equal("Admin");
          }
        );
        cy.request({
          url: "/api/admin/branches/my/invoices?page=1&limit=10",
          failOnStatusCode: false,
        })
          .its("status")
          .should("eq", 401);
        cy.request<{
          items: {
            warehouseid: number;
            productQuantity: number;
            totalQuantity: number;
            productCount: number;
          }[];
        }>({
          url: "/api/admin/warehouses?productId=" + owned.productId,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          const warehouse = body.items.find(
            (item) => Number(item.warehouseid) === owned.warehouseId
          );
          expect(warehouse).not.to.equal(undefined);
          expect(warehouse?.productQuantity).to.equal(7);
          expect(warehouse?.totalQuantity).to.equal(7);
          expect(warehouse?.productCount).to.equal(1);
        });
        cy.request<BranchProductRow[]>(`/api/admin/branches/${owned.branchBId}/products`).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            expect(body.find((row) => row.ProductId === owned.productId)).to.include({
              branchproductid: owned.branchBProductId,
              branchid: owned.branchBId,
              ProductId: owned.productId,
              quantity: branchBQuantityBefore,
            });
          }
        );
        cy.request<AdminInvoice[]>({
          url: "/api/admin/invoices",
          failOnStatusCode: false,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
          expect(invoice?.Invoice_Details).to.have.length(quantity);
          expect(
            invoice?.Invoice_Details.map((detail) => detail.warranty?.warrantycode)
          ).to.have.members(generatedWarrantyCodes);
          expect(
            invoice?.Invoice_Details.every(
              (detail) => Number(detail.warranty?.branchid) === owned.branchId
            )
          ).to.equal(true);
        });
        cy.request<BranchProductRow[]>(`/api/admin/branches/${owned.branchId}/products`).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            expect(body.find((row) => row.ProductId === owned.productId)).to.include({
              branchproductid: owned.branchProductId,
              quantity: 3,
            });
          }
        );

        cy.then(() => {
          cy.intercept("GET", "/api/admin/invoices").as("loadAdminInvoiceJourney");
          cy.visit("/admin/invoices");
          cy.wait("@loadAdminInvoiceJourney").its("response.statusCode").should("eq", 200);
          cy.contains("h1", "مدیریت فاکتورها").should("be.visible");
          cy.contains("tr", factorGuid).contains("button", "مشاهده فاکتور").click();
          cy.get('[role="dialog"][aria-labelledby="admin-invoice-details-title"]')
            .should("contain.text", factorGuid)
            .and("contain.text", customerName)
            .and("contain.text", productName);
          cy.get('[role="dialog"][aria-labelledby="admin-invoice-details-title"]')
            .contains("button", "بستن")
            .click();
        });

        cy.then(() => {
          const warrantyCode = generatedWarrantyCodes[0];
          expect(warrantyCode).to.be.a("string");
          expect(warrantyCode).not.to.equal("");
          cy.clearCookies();
          cy.clearLocalStorage();
          cy.request({
            url: "/products/" + categorySlug + "/" + subcategorySlug + "/" + productSlug,
          }).then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.contain(productName);
          });
          cy.intercept("POST", "/api/public/warranty-check").as("lookupPublicWarranty");
          cy.visit("/support/warranty-tracking");
          cy.get("#warranty-code").type(warrantyCode);
          cy.get('.warranty-page form button[type="submit"]').click();
          cy.wait("@lookupPublicWarranty").then(({ request, response }) => {
            expect(request.body).to.deep.equal({ warrantycode: warrantyCode, checkOnly: true });
            expect(response?.statusCode).to.equal(200);
            expect(response?.body).to.include({ status: "active" });
            expect(response?.body.data).to.include({ status: "Active", isValid: true });
            expect(response?.body.data).not.to.have.property("customer_phone");
            expect(response?.body.data).not.to.have.property("customer_name");
          });
          cy.get("@lookupPublicWarranty.all").should("have.length", 1);
          cy.contains("h4", "تایید اطلاعات گارانتی").should("be.visible");
          cy.contains(".warranty-page span", "فعال").should("be.visible");

          cy.then(() => loginAsAdminApi());
          cy.request<AdminInvoice[]>({
            url: "/api/admin/invoices",
            failOnStatusCode: false,
          }).then(({ status, body }) => {
            expect(status).to.equal(200);
            const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
            const warranty = invoice?.Invoice_Details.find(
              (detail) => detail.warranty?.warrantycode === warrantyCode
            )?.warranty;
            expect(warranty?.status).to.equal("Active");
          });

          cy.clearCookies();
          cy.clearLocalStorage();
          cy.intercept("POST", "/api/public/warranty-check").as("confirmPublicWarranty");
          cy.contains(".warranty-page button", "تایید و ثبت درخواست").click();
          cy.wait("@confirmPublicWarranty").then(({ request, response }) => {
            expect(request.body).to.deep.equal({ warrantycode: warrantyCode, confirm: true });
            expect(response?.statusCode).to.equal(200);
            expect(response?.body).to.include({ status: "success" });
            expect(response?.body.data).to.include({ status: "Requested", isValid: true });
          });
          cy.get("@confirmPublicWarranty.all").should("have.length", 1);
          cy.contains("h3", "درخواست بررسی گارانتی با موفقیت ثبت شد").should("be.visible");

          cy.contains(".warranty-page button", "بررسی گارانتی دیگر").click();
          cy.intercept("POST", "/api/public/warranty-check").as("repeatPublicWarrantyCheck");
          cy.get("#warranty-code").type(warrantyCode);
          cy.get('.warranty-page form button[type="submit"]').click();
          cy.wait("@repeatPublicWarrantyCheck").then(({ request, response }) => {
            expect(request.body).to.deep.equal({ warrantycode: warrantyCode, checkOnly: true });
            expect(response?.statusCode).to.equal(200);
            expect(response?.body).to.include({ status: "already_requested" });
            expect(response?.body.data).to.include({ status: "Requested", isValid: true });
            expect(response?.body.data).not.to.have.property("customer_phone");
            expect(response?.body.data).not.to.have.property("customer_name");
          });
          cy.get("@repeatPublicWarrantyCheck.all").should("have.length", 1);
          cy.contains("h3", "درخواست قبلاً ثبت شده است").should("be.visible");
          cy.contains(".warranty-page button", "تایید و ثبت درخواست").should("not.exist");
          cy.request({
            method: "POST",
            url: "/api/public/warranty-check",
            body: { warrantycode: warrantyCode, confirm: true },
          }).then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body).to.include({ status: "already_requested" });
            expect(body.data).to.include({ status: "Requested", isValid: true });
          });

          cy.then(() => loginAs("branchA"));
          cy.request<{
            requests: {
              warrantycode: string;
              status: string;
              customer_name: string;
              customer_phone: string;
            }[];
          }>({ url: "/api/admin/branches/my/requests?page=1&limit=10" }).then(
            ({ status, body }) => {
              expect(status).to.equal(200);
              const matchingRequests = body.requests.filter(
                (request) => request.warrantycode === warrantyCode
              );
              expect(matchingRequests).to.have.length(1);
              expect(matchingRequests[0]).to.include({
                status: "Requested",
                customer_name: customerName,
                customer_phone: customerPhone,
              });
            }
          );

          cy.then(() => loginAsAdminApi());
          cy.request<AdminInvoice[]>({
            url: "/api/admin/invoices",
            failOnStatusCode: false,
          }).then(({ status, body }) => {
            expect(status).to.equal(200);
            const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
            const warranty = invoice?.Invoice_Details.find(
              (detail) => detail.warranty?.warrantycode === warrantyCode
            )?.warranty;
            expect(warranty?.status).to.equal("Requested");
          });

          cy.intercept("GET", "/api/admin/warranty/requests?page=1&limit=10").as(
            "loadAdminWarrantyRequests"
          );
          cy.visit("/admin/branches");
          cy.get('[role="tab"]').contains("درخواست‌های بررسی").click();
          cy.wait("@loadAdminWarrantyRequests").then(({ response }) => {
            expect(response?.statusCode).to.equal(200);
            const matchingRequests = response?.body.requests.filter(
              (row: { warrantycode: string }) => row.warrantycode === warrantyCode
            );
            expect(matchingRequests).to.have.length(1);
            const request = matchingRequests?.[0];
            expect(request).to.include({
              warrantycode: warrantyCode,
              customer_name: customerName,
              customer_phone: customerPhone,
            });
          });
          cy.contains(".warranty-requests-table tr", warrantyCode)
            .should("contain.text", customerName)
            .find(`a[href="tel:${customerPhone}"]`)
            .should("exist");

          cy.intercept("PUT", "/api/admin/warranty/requests").as("resolveWarrantyRequest");
          cy.intercept("GET", "/api/admin/warranty/requests?page=1&limit=10").as(
            "reloadWarrantyRequests"
          );
          cy.contains(".warranty-requests-table tr", warrantyCode)
            .contains("button", "حل درخواست")
            .click();
          cy.get(".ant-modal-confirm").should("be.visible").find(".ant-btn-primary").click();
          cy.wait("@resolveWarrantyRequest").then(({ request, response }) => {
            expect(request.body).to.include({ action: "resolve" });
            expect(request.body.warrantyId).to.be.greaterThan(0);
            expect(response?.statusCode).to.equal(200);
            expect(response?.body.newStatus).to.equal("Active");
          });
          cy.wait("@reloadWarrantyRequests").then(({ response }) => {
            expect(response?.statusCode).to.equal(200);
            expect(
              response?.body.requests.some(
                (request: { warrantycode: string }) => request.warrantycode === warrantyCode
              )
            ).to.equal(false);
          });
          cy.contains(".warranty-requests-table tr", warrantyCode).should("not.exist");
          cy.request<AdminInvoice[]>({
            url: "/api/admin/invoices",
            failOnStatusCode: false,
          }).then(({ status, body }) => {
            expect(status).to.equal(200);
            const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
            const warranty = invoice?.Invoice_Details.find(
              (detail) => detail.warranty?.warrantycode === warrantyCode
            )?.warranty;
            expect(warranty?.status).to.equal("Active");
          });

          const expiredWarrantyCode = generatedWarrantyCodes[1];
          cy.request<AdminInvoice[]>({
            url: "/api/admin/invoices",
            failOnStatusCode: false,
          }).then(({ status, body }) => {
            expect(status).to.equal(200);
            const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
            const warranty = invoice?.Invoice_Details.find(
              (detail) => detail.warranty?.warrantycode === expiredWarrantyCode
            )?.warranty;
            expect(warranty?.warrantyid).to.be.greaterThan(0);
            cy.request({
              method: "POST",
              url: "/api/admin/warranty/update",
              body: {
                warrantyData: {
                  warrantyid: warranty?.warrantyid,
                  warrantycode: expiredWarrantyCode,
                  startdate: "2024-01-01T00:00:00.000Z",
                  expirydate: "2025-01-01T00:00:00.000Z",
                },
              },
            }).then(({ status: updateStatus, body: updateBody }) => {
              expect(updateStatus).to.equal(200);
              expect(updateBody.warranty).to.include({
                warrantyid: warranty?.warrantyid,
                warrantycode: expiredWarrantyCode,
                status: "Expired",
              });
            });
          });

          cy.clearCookies();
          cy.clearLocalStorage();
          cy.intercept("POST", "/api/public/warranty-check").as("checkExpiredWarranty");
          cy.visit("/support/warranty-tracking");
          cy.get("#warranty-code").type(expiredWarrantyCode);
          cy.get('.warranty-page form button[type="submit"]').click();
          cy.wait("@checkExpiredWarranty").then(({ request, response }) => {
            expect(request.body).to.deep.equal({
              warrantycode: expiredWarrantyCode,
              checkOnly: true,
            });
            expect(response?.statusCode).to.equal(200);
            expect(response?.body).to.include({ status: "expired" });
            expect(response?.body.data).to.include({ status: "Expired", isValid: false });
          });
          cy.get("@checkExpiredWarranty.all").should("have.length", 1);
          cy.contains("h3", "گارانتی منقضی شده است").should("be.visible");
          cy.contains("h4", "تایید اطلاعات گارانتی").should("not.exist");
          cy.contains(".warranty-page button", "تایید و ثبت درخواست").should("not.exist");

          cy.then(() => loginAsAdminApi());
          cy.request<AdminInvoice[]>({
            url: "/api/admin/invoices",
            failOnStatusCode: false,
          }).then(({ status, body }) => {
            expect(status).to.equal(200);
            const invoice = body.find((row) => row.Invoiceid === owned.invoiceId);
            const warranty = invoice?.Invoice_Details.find(
              (detail) => detail.warranty?.warrantycode === expiredWarrantyCode
            )?.warranty;
            expect(warranty?.status).to.equal("Expired");
          });
          cy.request({
            method: "DELETE",
            url: `/api/admin/invoices?invoiceId=${owned.invoiceId}`,
          }).then(({ status }) => {
            expect(status).to.equal(200);
          });
          cy.request({
            url: `/api/admin/invoices/${owned.invoiceId}`,
            failOnStatusCode: false,
          })
            .its("status")
            .should("eq", 404);
          cy.request<BranchProductRow[]>({
            url: `/api/admin/branches/${owned.branchId}/products`,
          }).then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body.find((row) => row.ProductId === owned.productId)?.quantity).to.equal(3);
          });
          cy.request<{
            items: { warehouseid: number; productQuantity: number; totalQuantity: number }[];
          }>({ url: `/api/admin/warehouses?productId=${owned.productId}` }).then(
            ({ status, body }) => {
              expect(status).to.equal(200);
              const warehouse = body.items.find(
                (item) => Number(item.warehouseid) === owned.warehouseId
              );
              expect(warehouse?.productQuantity).to.equal(7);
              expect(warehouse?.totalQuantity).to.equal(7);
            }
          );
        });
      });
  });

  it("keeps the branch invoice draft after a failed save and persists one retry", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categoryName = `دسته بازیابی فاکتور شعبه ${suffix}`;
    const productName = `محصول بازیابی فاکتور شعبه ${suffix}`;
    const productSlug = `e2e-inv-retry-${suffix}`;
    const subcategorySlug = `e2e-inv-retry-sub-${suffix}`;
    const customerName = `QA branch retry buyer ${suffix}`;
    const customerPhone = "09123456789";
    const unitPrice = 8 * 123456;
    const warrantyCodes: string[] = [];
    let branchUserId = 0;

    cy.then(() => loginAs("admin"));
    cy.task<number>("admin:branch-id", "branchA")
      .then((branchId) => {
        owned.branchId = branchId;
        return cy.task<number>("admin:user-id", "branchA");
      })
      .then((userId) => {
        branchUserId = userId;
        return cy.request<CategoryCreated>({
          method: "POST",
          url: "/api/categories/createCategory",
          body: {
            type: "Category",
            data: {
              name: categoryName,
              slug: `e2e-inv-retry-cat-${suffix}`,
              available: true,
              seoTitle: `عنوان دسته بازیابی ${suffix}`,
              seoDescription: `شرح دسته بازیابی ${suffix}`,
              seoKeywords: [`invoice-retry-${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.categoryId = body.category.CategoryID;
        return cy.request<SubcategoryCreated>({
          method: "POST",
          url: "/api/categories/createSubcategory",
          body: {
            type: "Subcategory",
            data: {
              name: `زیردسته بازیابی فاکتور ${suffix}`,
              slug: subcategorySlug,
              available: true,
              parentCategoryId: owned.categoryId,
              seoTitle: `عنوان زیردسته بازیابی ${suffix}`,
              seoDescription: `شرح زیردسته بازیابی ${suffix}`,
              seoKeywords: [`invoice-retry-sub-${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: productName,
            Slug: productSlug,
            Description: `invoice-retry-${suffix}`,
            CategoryId: owned.categoryId,
            CategoryContentId: String(body.subcategory.CategoryContentId),
            Available: true,
            Price: "10",
            Discount: "2",
            Name: `شرح محصول بازیابی ${suffix}`,
            SEO_Title: `عنوان محصول بازیابی ${suffix}`,
            SEO_Description: `شرح محصول بازیابی ${suffix}`,
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.productId = body.ProductId;
        return cy.request<BranchProductRow>({
          method: "POST",
          url: `/api/admin/branches/${owned.branchId}/products`,
          body: { productId: owned.productId, quantity: 2 },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        owned.branchProductId = body.branchproductid;

        cy.then(() => loginAs("branchA"));
        cy.visit("/admin/branches/my");
        cy.contains("h1", "مدیریت شعبه من").should("be.visible");
        cy.get('[role="tab"]').contains("فاکتورها و گارانتی‌ها").click();
        cy.contains("button", "ثبت فاکتور جدید").click();
        cy.get(".invoice-modal").should("be.visible");
        cy.get('input[placeholder="نام و نام خانوادگی خریدار"]').type(customerName);
        cy.get('input[placeholder="مثال: 09123456789"]').type(customerPhone);
        cy.contains(".invoice-modal button", "بعدی").click();

        cy.get('[aria-label="جستجوی محصول"]').type(productName);
        cy.contains(".invoice-modal tr", productName)
          .should("be.visible")
          .within(() => {
            cy.get('input[aria-label="تعداد محصول"]').type("1").should("have.value", "1");
          });

        cy.intercept("POST", "/api/admin/warranty/generate-batch").as("generateRetryWarranty");
        cy.contains(".invoice-modal button", "بعدی").click();
        cy.wait("@generateRetryWarranty").then(({ request, response }) =>
          cy.task<string>("admin:branch-code", "branchA").then((branchCode) => {
            expect(response?.statusCode).to.equal(200);
            expect(request.body).to.include({ count: 1, branchCode });
            warrantyCodes.push(...(response?.body.warrantyCodes as string[]));
            expect(warrantyCodes).to.have.length(1);
          })
        );
        cy.contains(".invoice-modal button", "بعدی").click();
        cy.then(() => {
          cy.get(".invoice-modal")
            .should("contain.text", customerName)
            .and("contain.text", customerPhone)
            .and("contain.text", productName)
            .and("contain.text", warrantyCodes[0]);
        });

        cy.intercept(
          { method: "POST", url: "/api/admin/invoices", times: 1 },
          { statusCode: 500, body: { error: "controlled invoice save failure" } }
        ).as("failedInvoiceSave");
        cy.contains(".invoice-modal button", "ثبت فاکتور").click();
        cy.wait("@failedInvoiceSave").then(({ request, response }) => {
          expect(response?.statusCode).to.equal(500);
          expect(request.body.branchId).to.equal(owned.branchId);
          expect(request.body.invoiceData).to.include({
            Fullname: customerName,
            Phonenumber: customerPhone,
            UserId: branchUserId,
            TotalAmount: unitPrice,
          });
        });
        cy.get('.invoice-modal [role="alert"]')
          .should("be.visible")
          .and("contain.text", "خطا در ثبت فاکتور");
        cy.then(() => {
          cy.get(".invoice-modal")
            .should("be.visible")
            .and("contain.text", customerName)
            .and("contain.text", customerPhone)
            .and("contain.text", productName)
            .and("contain.text", warrantyCodes[0]);
        });
        cy.contains(".invoice-modal button", "ثبت فاکتور").should("be.enabled");

        cy.request<BranchInvoice[]>({ url: `/api/admin/branches/${owned.branchId}/invoices` }).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            expect(body.some((invoice) => invoice.Fullname === customerName)).to.equal(false);
          }
        );
        cy.request<BranchProductRow[]>({
          url: `/api/admin/branches/${owned.branchId}/products`,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.find((row) => row.ProductId === owned.productId)?.quantity).to.equal(2);
        });

        cy.intercept("POST", "/api/admin/invoices").as("retryInvoiceSave");
        cy.contains(".invoice-modal button", "ثبت فاکتور").click();
        cy.wait("@retryInvoiceSave").then(({ request, response }) => {
          expect(response?.statusCode).to.equal(201);
          expect(request.body.branchId).to.equal(owned.branchId);
          expect(request.body.invoiceData).to.include({
            Fullname: customerName,
            Phonenumber: customerPhone,
            UserId: branchUserId,
            TotalAmount: unitPrice,
          });
          const lines = request.body.invoiceData.products as {
            ProductId: number;
            quantity: number;
            price: number;
            total_price: number;
            warranty: Warranty & { hasWarranty: boolean };
          }[];
          expect(lines).to.have.length(1);
          expect(lines[0]).to.include({
            ProductId: owned.productId,
            quantity: 1,
            price: unitPrice,
            total_price: unitPrice,
          });
          expect(lines[0].warranty).to.include({
            hasWarranty: true,
            warrantycode: warrantyCodes[0],
          });
          owned.invoiceId = response?.body.invoice.Invoiceid;
          expect(owned.invoiceId).to.be.greaterThan(0);
        });

        cy.then(() => loginAsAdminApi());
        cy.request<AdminInvoice[]>({
          url: "/api/admin/invoices",
          failOnStatusCode: false,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          const matchingInvoices = body.filter((invoice) => invoice.Fullname === customerName);
          expect(matchingInvoices).to.have.length(1);
          expect(matchingInvoices[0]).to.include({
            Invoiceid: owned.invoiceId,
            Phonenumber: customerPhone,
            UserId: branchUserId,
            TotalAmount: unitPrice,
          });
          expect(matchingInvoices[0].Invoice_Details).to.have.length(1);
          expect(matchingInvoices[0].Invoice_Details[0]).to.include({
            ProductId: owned.productId,
            quantity: 1,
            price: unitPrice,
            total_price: unitPrice,
          });
          expect(matchingInvoices[0].Invoice_Details[0].warranty?.warrantycode).to.equal(
            warrantyCodes[0]
          );
        });
        cy.request<BranchProductRow[]>({
          url: `/api/admin/branches/${owned.branchId}/products`,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.find((row) => row.ProductId === owned.productId)?.quantity).to.equal(1);
        });
      });
  });
});
