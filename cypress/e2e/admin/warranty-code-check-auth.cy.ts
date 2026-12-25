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

type AuthRole = "branchA" | "public" | "admin";
type ExpectedRole = "Branch" | "Public" | "Admin";

function loginAndVerify(role: AuthRole, expectedRole: ExpectedRole, expectedUserId?: number) {
  cy.clearCookies({ log: false });
  cy.clearLocalStorage({ log: false });

  return cy.task<number>("admin:user-id", role, { log: false }).then((userId) => {
    if (expectedUserId !== undefined) expect(userId).to.equal(expectedUserId);

    return cy.task<string>("admin:user-role", role, { log: false }).then((databaseRole) => {
      expect(databaseRole).to.equal(expectedRole);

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
                  expect(body.user.userId).to.equal(userId);
                  expect(body.user.role).to.equal(expectedRole);
                });
            })
        );
    });
  });
}

function expectedWarranty(fixture: WarrantyCreateOwnershipFixture): WarrantyRow {
  return {
    warrantyid: fixture.warrantyId,
    warrantycode: fixture.warrantyCode,
    branchid: fixture.branchAId,
    status: "Active",
    invoicedetailid: fixture.invoiceDetailId,
    ProductId: fixture.productId,
    userid: fixture.branchAUserId,
    startdate: "2026-01-01",
    expirydate: "2099-01-01",
  };
}

describe("warranty code check authorization over HTTP", () => {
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

  it("restricts warranty-code existence checks to Admin", () => {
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
        return cy.task<BranchIdentityPair>("admin:warranty-create-branch-db-identities", null, {
          log: false,
        });
      })
      .then((verified) => {
        expect(verified).to.deep.equal(identities);
        const ownedFixture = fixture;
        expect(ownedFixture, "created warranty fixture").not.to.equal(undefined);
        if (!ownedFixture) throw new Error("Warranty fixture setup failed");

        return cy
          .task<WarrantyCreateOwnershipRead>("admin:read-warranty-create-ownership-fixture", null, {
            log: false,
          })
          .then(({ warranty, attemptedWarranties }) => {
            expect(warranty).to.deep.equal(expectedWarranty(ownedFixture));
            expect(attemptedWarranties).to.deep.equal([]);
            if (!warranty) throw new Error("The exact warranty fixture is missing");
            warrantyBefore = warranty;
          });
      })
      .then(() => {
        const ownedFixture = fixture;
        expect(ownedFixture, "created warranty fixture").not.to.equal(undefined);
        if (!ownedFixture) throw new Error("Warranty fixture setup failed");

        return loginAndVerify("branchA", "Branch", identities.branchA.userId)
          .then(() =>
            cy
              .request<{ error: string }>({
                method: "POST",
                url: "/api/admin/warranty/check",
                body: { warrantycode: ownedFixture.warrantyCode },
                failOnStatusCode: false,
              })
              .then(({ status }) => {
                expect(status).to.equal(403);
              })
          )
          .then(() => loginAndVerify("public", "Public"))
          .then(() =>
            cy
              .request<{ error: string }>({
                method: "POST",
                url: "/api/admin/warranty/check",
                body: { warrantycode: ownedFixture.warrantyCode },
                failOnStatusCode: false,
              })
              .then(({ status }) => {
                expect(status).to.equal(403);
              })
          )
          .then(() => loginAndVerify("admin", "Admin"))
          .then(() =>
            cy
              .request<{ isUnique: boolean }>({
                method: "POST",
                url: "/api/admin/warranty/check",
                body: { warrantycode: ownedFixture.warrantyCode },
              })
              .then(({ status, body }) => {
                expect(status).to.equal(200);
                expect(body).to.deep.equal({ isUnique: false });
              })
          )
          .then(() =>
            cy
              .task<WarrantyCreateOwnershipRead>(
                "admin:read-warranty-create-ownership-fixture",
                null,
                { log: false }
              )
              .then(({ warranty, attemptedWarranties }) => {
                expect(warrantyBefore, "independent warranty row before checks").not.to.equal(
                  undefined
                );
                expect(warranty).to.deep.equal(warrantyBefore);
                expect(warranty).to.deep.equal(expectedWarranty(ownedFixture));
                expect(attemptedWarranties).to.deep.equal([]);
              })
          );
      });
  });
});
