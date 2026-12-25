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

function loginAsBranchA(expectedUserId: number) {
  cy.clearCookies({ log: false });
  cy.clearLocalStorage({ log: false });
  return cy
    .task<{ username: string; password: string }>("admin:credentials", "branchA", {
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
              expect(body.user.role).to.equal("Branch");
            });
        })
    );
}

describe("Branch A warranty creation ownership over HTTP", () => {
  let fixture: WarrantyCreateOwnershipFixture | undefined;

  beforeEach(() => {
    fixture = undefined;
  });

  afterEach(() => {
    cy.task<WarrantyCreateOwnershipCleanup>(
      "admin:cleanup-warranty-create-ownership-fixture",
      null,
      {
        log: false,
      }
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

  it("rejects Branch A creating a warranty assigned to Branch B", () => {
    let identities: BranchIdentityPair;
    return cy
      .task<BranchIdentityPair>("admin:warranty-create-branch-db-identities", null, {
        log: false,
      })
      .then((verified) => {
        identities = verified;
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
        return cy.task<BranchIdentityPair>("admin:warranty-create-branch-db-identities", null, {
          log: false,
        });
      })
      .then((verified) => {
        expect(verified).to.deep.equal(identities);
        return loginAsBranchA(verified.branchA.userId);
      })
      .then(() => {
        const owned = fixture;
        expect(owned, "created warranty fixture").to.not.equal(undefined);
        return cy
          .request({
            method: "POST",
            url: "/api/admin/warranty/create",
            body: {
              invoiceId: owned!.invoiceId,
              invoiceDetailId: owned!.invoiceDetailId,
              productId: owned!.productId,
              warrantyData: {
                warrantycode: owned!.attemptedWarrantyCode,
                startdate: "2026-01-02",
                expirydate: "2099-01-01",
                dontReduceStock: true,
                branchId: owned!.branchBId,
              },
            },
            failOnStatusCode: false,
          })
          .then(({ status }) => {
            expect(status).to.equal(403);
          });
      })
      .then(() => {
        const owned = fixture;
        expect(owned, "created warranty fixture").to.not.equal(undefined);
        return cy
          .task<WarrantyCreateOwnershipRead>("admin:read-warranty-create-ownership-fixture", null, {
            log: false,
          })
          .then(({ warranty, attemptedWarranties }) => {
            expect(warranty).to.deep.equal({
              warrantyid: owned!.warrantyId,
              warrantycode: owned!.warrantyCode,
              branchid: owned!.branchAId,
              status: "Active",
              invoicedetailid: owned!.invoiceDetailId,
              ProductId: owned!.productId,
              userid: owned!.branchAUserId,
              startdate: "2026-01-01",
              expirydate: "2099-01-01",
            });
            expect(attemptedWarranties).to.deep.equal([]);
          });
      });
  });
});
