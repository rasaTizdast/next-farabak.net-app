export {};

type WarrantyOwnershipFixture = {
  warrantyId: number;
  invoiceDetailId: number;
  invoiceId: number;
  productId: number;
  branchId: number;
  transferTargetBranchId: number;
  branchAStockId: number;
  branchBStockId: number;
  userId: number;
  warrantyCode: string;
};

type BranchAIdentity = { userId: number; branchId: number };

type WarrantyTransferState = {
  warranty: {
    warrantyid: number;
    warrantycode: string;
    branchid: number;
    ProductId: number;
    status: string | null;
    startdate: string | null;
    expirydate: string | null;
  } | null;
  stockRows: Array<{
    branchproductid: number;
    branchid: number;
    ProductId: number;
    quantity: number | null;
  }>;
};

type WarrantyRow = {
  warrantyid: number;
  warrantycode: string;
  branchid: number;
  status: string | null;
  invoicedetailid: number;
  ProductId: number;
  userid: number;
  startdate: string | null;
  expirydate: string | null;
};

type WarrantyOwnershipCleanup = {
  removed: boolean;
  integrityMismatch: boolean;
  absent: {
    warranty: boolean;
    invoiceDetail: boolean;
    invoice: boolean;
    product: boolean;
    stockRows: boolean;
  };
  ids: Pick<
    WarrantyOwnershipFixture,
    | "warrantyId"
    | "invoiceDetailId"
    | "invoiceId"
    | "productId"
    | "branchAStockId"
    | "branchBStockId"
  > | null;
};

function loginAs(role: "admin" | "branchA" | "branchB", expectedUserId: number) {
  const expectedRole = role === "admin" ? "Admin" : "Branch";
  cy.clearCookies({ log: false });
  cy.clearLocalStorage({ log: false });
  return cy
    .task<{ username: string; password: string }>("admin:credentials", role, {
      log: false,
    })
    .then(({ username, password }) =>
      cy
        .request({
          method: "POST",
          url: "/api/auth/login",
          body: { username, password },
        })
        .then(({ status }) => {
          expect(status).to.equal(200);
          return cy
            .request<{ user: { userId: number; role: string } }>({
              url: "/api/auth/profile",
            })
            .then(({ status: profileStatus, body }) => {
              expect(profileStatus).to.equal(200);
              expect(body.user.userId).to.equal(expectedUserId);
              expect(body.user.role).to.equal(expectedRole);
            });
        })
    );
}

describe("branch warranty ownership over HTTP", () => {
  let fixture: WarrantyOwnershipFixture | undefined;

  beforeEach(() => {
    fixture = undefined;
  });

  afterEach(() => {
    cy.task<WarrantyOwnershipCleanup>("admin:cleanup-warranty-ownership-fixture", null, {
      log: false,
    }).then((cleanup) => {
      expect(cleanup.absent).to.deep.equal({
        warranty: true,
        invoiceDetail: true,
        invoice: true,
        product: true,
        stockRows: true,
      });
      expect(cleanup.integrityMismatch).to.equal(false);
      if (fixture) {
        expect(cleanup.removed).to.equal(true);
        expect(cleanup.ids).to.deep.equal({
          warrantyId: fixture.warrantyId,
          invoiceDetailId: fixture.invoiceDetailId,
          invoiceId: fixture.invoiceId,
          productId: fixture.productId,
          branchAStockId: fixture.branchAStockId,
          branchBStockId: fixture.branchBStockId,
        });
      } else {
        expect(cleanup.removed).to.equal(false);
        expect(cleanup.ids).to.equal(null);
      }
    });
  });

  it("rejects Branch A updates and deletes of Branch B warranty data", () => {
    cy.task<number>("admin:branch-id", "branchB", { log: false })
      .then((branchBId) =>
        cy
          .task<WarrantyOwnershipFixture>("admin:create-warranty-ownership-fixture", null, {
            log: false,
          })
          .then((created) => {
            fixture = created;
            expect(created.branchId).to.equal(branchBId);
            return created;
          })
      )
      .then((owned) => {
        return cy
          .task<BranchAIdentity>("admin:branch-a-db-identity", null, { log: false })
          .then((branchA) => {
            expect(branchA.branchId).not.to.equal(owned.branchId);
            return loginAs("branchA", branchA.userId).then(() =>
              cy
                .request({
                  method: "POST",
                  url: "/api/admin/warranty/update",
                  body: {
                    warrantyData: {
                      warrantyid: owned.warrantyId,
                      warrantycode: `attempted-${owned.warrantyCode}`,
                      startdate: "2026-02-01",
                      expirydate: "2099-02-01",
                    },
                  },
                  failOnStatusCode: false,
                })
                .its("status")
                .should("eq", 403)
            );
          });
      })
      .then(() => {
        const owned = fixture;
        expect(owned !== undefined, "created warranty fixture").to.equal(true);
        cy.request({
          method: "POST",
          url: "/api/admin/warranty/delete",
          body: { warrantyId: owned!.warrantyId },
          failOnStatusCode: false,
        })
          .its("status")
          .should("eq", 403);
      })
      .then(() => {
        const owned = fixture;
        expect(owned !== undefined, "created warranty fixture").to.equal(true);
        cy.task<WarrantyRow | null>("admin:read-warranty-ownership-fixture", null, {
          log: false,
        }).then((warranty) => {
          expect(warranty).to.deep.equal({
            warrantyid: owned!.warrantyId,
            warrantycode: owned!.warrantyCode,
            branchid: owned!.branchId,
            status: "Active",
            invoicedetailid: owned!.invoiceDetailId,
            ProductId: owned!.productId,
            userid: owned!.userId,
            startdate: "2026-01-01",
            expirydate: "2099-01-01",
          });
        });
      });
  });

  it("prevents a Branch from transferring its warranty to another Branch", () => {
    cy.task<WarrantyOwnershipFixture>("admin:create-warranty-ownership-fixture", null, {
      log: false,
    })
      .then((created) => {
        fixture = created;
        expect(created.transferTargetBranchId).not.to.equal(created.branchId);
        return cy.task<number>("admin:user-id", "branchB", { log: false });
      })
      .then((userId) => loginAs("branchB", userId))
      .then(() =>
        cy.task<WarrantyTransferState>("admin:read-warranty-transfer-state", null, {
          log: false,
        })
      )
      .then((before) => {
        const owned = fixture;
        expect(owned).not.to.equal(undefined);
        if (!owned) throw new Error("The exact warranty transfer fixture is missing");

        expect(before.warranty).to.deep.equal({
          warrantyid: owned.warrantyId,
          warrantycode: owned.warrantyCode,
          branchid: owned.branchId,
          ProductId: owned.productId,
          status: "Active",
          startdate: "2026-01-01",
          expirydate: "2099-01-01",
        });
        expect(before.stockRows).to.deep.equal([
          {
            branchproductid: owned.branchAStockId,
            branchid: owned.transferTargetBranchId,
            ProductId: owned.productId,
            quantity: 3,
          },
          {
            branchproductid: owned.branchBStockId,
            branchid: owned.branchId,
            ProductId: owned.productId,
            quantity: 4,
          },
        ]);

        return cy
          .request({
            method: "POST",
            url: "/api/admin/warranty/update",
            body: {
              warrantyData: {
                warrantyid: owned.warrantyId,
                warrantycode: owned.warrantyCode,
                startdate: "2026-01-01",
                expirydate: "2099-01-01",
                branchId: owned.transferTargetBranchId,
              },
            },
            failOnStatusCode: false,
          })
          .then((response) => {
            expect(response.status).to.equal(403);
            return cy.task<WarrantyTransferState>("admin:read-warranty-transfer-state", null, {
              log: false,
            });
          })
          .then((after) => {
            expect(after).to.deep.equal(before);
          });
      });
  });

  it("moves one exact stock unit when Admin transfers a warranty", () => {
    cy.task<WarrantyOwnershipFixture>("admin:create-warranty-ownership-fixture", null, {
      log: false,
    })
      .then((created) => {
        fixture = created;
        return cy.task<number>("admin:user-id", "admin", { log: false });
      })
      .then((userId) => loginAs("admin", userId))
      .then(() =>
        cy.task<WarrantyTransferState>("admin:read-warranty-transfer-state", null, {
          log: false,
        })
      )
      .then((before) => {
        const owned = fixture;
        expect(owned).not.to.equal(undefined);
        if (!owned) throw new Error("The exact warranty transfer fixture is missing");
        expect(before.warranty?.branchid).to.equal(owned.branchId);
        expect(before.stockRows.map(({ quantity }) => quantity)).to.deep.equal([3, 4]);

        return cy
          .request<{ warranty: { branchid: number } }>({
            method: "POST",
            url: "/api/admin/warranty/update",
            body: {
              warrantyData: {
                warrantyid: owned.warrantyId,
                warrantycode: owned.warrantyCode,
                startdate: "2026-01-01",
                expirydate: "2099-01-01",
                branchId: owned.transferTargetBranchId,
              },
            },
            log: false,
          })
          .then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body.warranty.branchid).to.equal(owned.transferTargetBranchId);
            return cy.task<WarrantyTransferState>("admin:read-warranty-transfer-state", null, {
              log: false,
            });
          })
          .then((after) => {
            expect(after.warranty).to.deep.equal({
              warrantyid: owned.warrantyId,
              warrantycode: owned.warrantyCode,
              branchid: owned.transferTargetBranchId,
              ProductId: owned.productId,
              status: "Active",
              startdate: "2026-01-01",
              expirydate: "2099-01-01",
            });
            expect(after.stockRows).to.deep.equal([
              {
                branchproductid: owned.branchAStockId,
                branchid: owned.transferTargetBranchId,
                ProductId: owned.productId,
                quantity: 2,
              },
              {
                branchproductid: owned.branchBStockId,
                branchid: owned.branchId,
                ProductId: owned.productId,
                quantity: 5,
              },
            ]);
          });
      });
  });

  it("deletes an Admin warranty without changing either branch stock row", () => {
    cy.task<WarrantyOwnershipFixture>("admin:create-warranty-ownership-fixture", null, {
      log: false,
    })
      .then((created) => {
        fixture = created;
        return cy.task<number>("admin:user-id", "admin", { log: false });
      })
      .then((userId) => loginAs("admin", userId))
      .then(() =>
        cy.task<WarrantyTransferState>("admin:read-warranty-transfer-state", null, {
          log: false,
        })
      )
      .then((before) => {
        const owned = fixture;
        expect(owned).not.to.equal(undefined);
        if (!owned) throw new Error("The exact warranty deletion fixture is missing");

        expect(before.warranty).to.deep.equal({
          warrantyid: owned.warrantyId,
          warrantycode: owned.warrantyCode,
          branchid: owned.branchId,
          ProductId: owned.productId,
          status: "Active",
          startdate: "2026-01-01",
          expirydate: "2099-01-01",
        });
        expect(before.stockRows).to.deep.equal([
          {
            branchproductid: owned.branchAStockId,
            branchid: owned.transferTargetBranchId,
            ProductId: owned.productId,
            quantity: 3,
          },
          {
            branchproductid: owned.branchBStockId,
            branchid: owned.branchId,
            ProductId: owned.productId,
            quantity: 4,
          },
        ]);

        cy.intercept("GET", "/api/admin/invoices").as("loadAdminInvoicesForWarrantyDelete");
        cy.intercept("GET", `/api/admin/branches/product-stock?productId=${owned.productId}`).as(
          "loadWarrantyBranchStock"
        );
        cy.intercept("POST", "/api/admin/warranty/delete").as("deleteAdminWarranty");
        cy.intercept("GET", `/api/admin/invoices/${owned.invoiceId}`).as(
          "reloadInvoiceAfterWarrantyDelete"
        );

        cy.visit("/admin/invoices");
        cy.wait("@loadAdminInvoicesForWarrantyDelete").its("response.statusCode").should("eq", 200);
        cy.contains("h1", "مدیریت فاکتورها").should("be.visible");
        const fixtureName = `e2e warranty ownership ${owned.warrantyCode}`;
        cy.contains("tr", fixtureName).contains("button", "مشاهده فاکتور").click();

        const invoiceDialog = '[role="dialog"][aria-labelledby="admin-invoice-details-title"]';
        const warrantyDialog = '[role="dialog"][aria-labelledby="warranty-management-title"]';
        cy.get(invoiceDialog).should("contain.text", fixtureName);
        cy.get(invoiceDialog).contains("button", "ویرایش گارانتی").click();
        cy.wait("@loadWarrantyBranchStock").then(({ request, response }) => {
          expect(request.url).to.contain(
            `/api/admin/branches/product-stock?productId=${owned.productId}`
          );
          expect(response?.statusCode).to.equal(200);
        });

        cy.get(warrantyDialog)
          .find('[role="switch"]')
          .should("have.attr", "aria-checked", "true")
          .click();
        cy.get(warrantyDialog).should(
          "contain.text",
          "با غیرفعال کردن گارانتی، اطلاعات گارانتی فعلی حذف خواهد شد."
        );
        cy.get(warrantyDialog).contains("button", "حذف گارانتی").click();
        cy.wait("@deleteAdminWarranty").then(({ request, response }) => {
          expect(request.body).to.deep.equal({ warrantyId: owned.warrantyId });
          expect(response?.statusCode).to.equal(200);
        });
        cy.wait("@reloadInvoiceAfterWarrantyDelete").then(({ request, response }) => {
          expect(request.url).to.contain(`/api/admin/invoices/${owned.invoiceId}`);
          expect(response?.statusCode).to.equal(200);
        });

        cy.get(warrantyDialog).should("not.exist");
        cy.get(invoiceDialog).contains("button", "افزودن گارانتی").should("be.visible");
        cy.task<WarrantyTransferState>("admin:read-warranty-transfer-state", null, {
          log: false,
        }).then((after) => {
          expect(after).to.deep.equal({ warranty: null, stockRows: before.stockRows });
        });
      });
  });
});
