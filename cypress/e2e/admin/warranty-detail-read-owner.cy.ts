export {};

type WarrantyCreateOwnershipFixture = {
  warrantyId: number;
  invoiceDetailId: number;
  invoiceId: number;
  productId: number;
  branchAId: number;
  branchBId: number;
  branchAUserId: number;
  branchBUserId: number;
  warrantyCode: string;
  attemptedWarrantyCode: string;
};

type BranchIdentity = { userId: number; branchId: number };
type BranchIdentityPair = { branchA: BranchIdentity; branchB: BranchIdentity };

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

type WarrantyCreateOwnershipRead = {
  warranty: WarrantyRow | null;
  attemptedWarranties: Array<{ warrantyid: number; warrantycode: string; branchid: number }>;
};

type WarrantyCreateOwnershipCleanup = {
  removed: boolean;
  integrityMismatch: boolean;
  absent: {
    warranty: boolean;
    invoiceDetail: boolean;
    invoice: boolean;
    product: boolean;
    attemptedWarranties: boolean;
  };
  ids: Pick<
    WarrantyCreateOwnershipFixture,
    "warrantyId" | "invoiceDetailId" | "invoiceId" | "productId" | "attemptedWarrantyCode"
  > | null;
};

function loginAs(
  role: "branchA" | "branchB" | "admin",
  expectedUserId: number,
  expectedRole: string
) {
  cy.clearCookies({ log: false });
  cy.clearLocalStorage({ log: false });
  return cy
    .task<{ username: string; password: string }>("admin:credentials", role, { log: false })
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

describe("warranty detail read ownership over HTTP", () => {
  let fixture: WarrantyCreateOwnershipFixture | undefined;

  beforeEach(() => {
    fixture = undefined;
  });

  afterEach(() => {
    cy.task<WarrantyCreateOwnershipCleanup>(
      "admin:cleanup-warranty-create-ownership-fixture",
      null,
      { log: false }
    ).then((cleanup) => {
      expect(cleanup.absent).to.deep.equal({
        warranty: true,
        invoiceDetail: true,
        invoice: true,
        product: true,
        attemptedWarranties: true,
      });
      expect(cleanup.integrityMismatch).to.equal(false);
      if (fixture) {
        expect(cleanup.removed).to.equal(true);
        expect(cleanup.ids).to.deep.equal({
          warrantyId: fixture.warrantyId,
          invoiceDetailId: fixture.invoiceDetailId,
          invoiceId: fixture.invoiceId,
          productId: fixture.productId,
          attemptedWarrantyCode: fixture.attemptedWarrantyCode,
        });
      } else {
        expect(cleanup.removed).to.equal(false);
        expect(cleanup.ids).to.equal(null);
      }
    });
  });

  it("limits warranty detail reads to the invoice owner and Admin", () => {
    let identities: BranchIdentityPair;
    let warrantyBefore: WarrantyRow | undefined;

    return cy
      .task<BranchIdentityPair>("admin:warranty-create-branch-db-identities", null, {
        log: false,
      })
      .then((verified) => {
        identities = verified;
        expect(verified.branchA.userId).not.to.equal(verified.branchB.userId);
        expect(verified.branchA.branchId).not.to.equal(verified.branchB.branchId);
        return cy.task<WarrantyCreateOwnershipFixture>(
          "admin:create-warranty-create-ownership-fixture",
          null,
          { log: false }
        );
      })
      .then((created) => {
        fixture = created;
        expect(created.branchAId).to.equal(identities.branchA.branchId);
        expect(created.branchBId).to.equal(identities.branchB.branchId);
        expect(created.branchAUserId).to.equal(identities.branchA.userId);
        expect(created.branchBUserId).to.equal(identities.branchB.userId);
        expect(created.branchAId).not.to.equal(created.branchBId);
        return cy
          .task<WarrantyCreateOwnershipRead>("admin:read-warranty-create-ownership-fixture", null, {
            log: false,
          })
          .then(({ warranty, attemptedWarranties }) => {
            expect(warranty).not.to.equal(null);
            expect(attemptedWarranties).to.deep.equal([]);
            if (!warranty) throw new Error("The exact warranty fixture is missing");
            warrantyBefore = warranty;
            expect(warranty).to.deep.equal({
              warrantyid: created.warrantyId,
              warrantycode: created.warrantyCode,
              branchid: created.branchAId,
              status: "Active",
              invoicedetailid: created.invoiceDetailId,
              ProductId: created.productId,
              userid: created.branchAUserId,
              startdate: "2026-01-01",
              expirydate: "2099-01-01",
            });
          });
      })
      .then(() => {
        const ownedFixture = fixture;
        const expectedWarranty = warrantyBefore;
        expect(ownedFixture, "created warranty fixture").not.to.equal(undefined);
        expect(expectedWarranty, "independent warranty row").not.to.equal(undefined);
        if (!ownedFixture || !expectedWarranty) throw new Error("Warranty fixture setup failed");

        cy.clearCookies({ log: false });
        cy.clearLocalStorage({ log: false });
        return cy
          .getCookies()
          .should("have.length", 0)
          .then(() =>
            cy
              .request<{ error: string }>({
                url: `/api/warranties/getByInvoiceDetail/${ownedFixture.invoiceDetailId}`,
                failOnStatusCode: false,
              })
              .then(({ status }) => {
                expect(status).to.equal(401);
              })
              .then(() =>
                loginAs("branchB", identities.branchB.userId, "Branch").then(() =>
                  cy
                    .request<{ error: string }>({
                      url: `/api/warranties/getByInvoiceDetail/${ownedFixture.invoiceDetailId}`,
                      failOnStatusCode: false,
                    })
                    .then(({ status }) => {
                      expect(status).to.equal(404);
                    })
                )
              )
              .then(() =>
                loginAs("branchA", identities.branchA.userId, "Branch").then(() =>
                  cy
                    .request<{ warranty: WarrantyRow | null }>({
                      url: `/api/warranties/getByInvoiceDetail/${ownedFixture.invoiceDetailId}`,
                    })
                    .then(({ status, body }) => {
                      expect(status).to.equal(200);
                      expect(body.warranty).to.deep.equal(expectedWarranty);
                    })
                )
              )
              .then(() =>
                cy
                  .task<number>("admin:user-id", "admin", { log: false })
                  .then((adminUserId) =>
                    cy.task<string>("admin:user-role", "admin", { log: false }).then((dbRole) => {
                      expect(dbRole).to.equal("Admin");
                      return loginAs("admin", adminUserId, "Admin");
                    })
                  )
                  .then(() =>
                    cy
                      .request<{ warranty: WarrantyRow | null }>({
                        url: `/api/warranties/getByInvoiceDetail/${ownedFixture.invoiceDetailId}`,
                      })
                      .then(({ status, body }) => {
                        expect(status).to.equal(200);
                        expect(body.warranty).to.deep.equal(expectedWarranty);
                      })
                  )
              )
              .then(() =>
                cy
                  .task<WarrantyCreateOwnershipRead>(
                    "admin:read-warranty-create-ownership-fixture",
                    null,
                    { log: false }
                  )
                  .then(({ warranty, attemptedWarranties }) => {
                    expect(warranty).to.deep.equal(expectedWarranty);
                    expect(attemptedWarranties).to.deep.equal([]);
                  })
              )
          );
      });
  });
});
