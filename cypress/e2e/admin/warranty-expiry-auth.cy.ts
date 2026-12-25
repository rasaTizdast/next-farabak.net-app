export {};

type WarrantyExpiryEntry = {
  product: { id: number; name: string };
  invoice: { id: number; fullname: string; userId: number };
  invoiceDetail: { id: number; invoiceId: number; productId: number; quantity: number };
  warranty: {
    id: number;
    code: string;
    branchId: number;
    userId: number;
    productId: number;
    invoiceDetailId: number;
    startDate: string;
    expiryDate: string;
    status: "Active";
  };
};

type WarrantyExpiryFixture = {
  suffix: string;
  branchA: WarrantyExpiryEntry;
  branchB: WarrantyExpiryEntry;
};

type BranchIdentity = { userId: number; branchId: number };
type BranchIdentityPair = { branchA: BranchIdentity; branchB: BranchIdentity };

type WarrantyRow = {
  warrantyid: number;
  warrantycode: string;
  branchid: number;
  userid: number;
  invoicedetailid: number;
  ProductId: number;
  startdate: string | null;
  expirydate: string | null;
  status: string | null;
};

type WarrantyExpiryCleanup = {
  removed: boolean;
  absent: { warranties: boolean; invoiceDetails: boolean; invoices: boolean; products: boolean };
  ids: {
    warrantyIds: number[];
    invoiceDetailIds: number[];
    invoiceIds: number[];
    productIds: number[];
  } | null;
};

type Role = "Branch" | "Admin";

function expectedRows(fixture: WarrantyExpiryFixture, status: "Active" | "Expired"): WarrantyRow[] {
  return [fixture.branchA, fixture.branchB]
    .map(({ warranty }) => ({
      warrantyid: warranty.id,
      warrantycode: warranty.code,
      branchid: warranty.branchId,
      userid: warranty.userId,
      invoicedetailid: warranty.invoiceDetailId,
      ProductId: warranty.productId,
      startdate: warranty.startDate,
      expirydate: warranty.expiryDate,
      status,
    }))
    .sort((left, right) => left.warrantyid - right.warrantyid);
}

function loginAndVerify(role: "branchA" | "admin", expectedRole: Role, expectedUserId?: number) {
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

describe("global warranty expiry authorization over HTTP", () => {
  let fixture: WarrantyExpiryFixture | undefined;

  beforeEach(() => {
    fixture = undefined;
  });

  afterEach(() => {
    cy.task<WarrantyExpiryCleanup>("admin:cleanup-warranty-expiry-fixture", null, {
      log: false,
    }).then((cleanup) => {
      expect(cleanup.absent).to.deep.equal({
        warranties: true,
        invoiceDetails: true,
        invoices: true,
        products: true,
      });
      if (fixture) {
        expect(cleanup.removed).to.equal(true);
        expect(cleanup.ids).to.deep.equal({
          warrantyIds: [fixture.branchA.warranty.id, fixture.branchB.warranty.id],
          invoiceDetailIds: [fixture.branchA.invoiceDetail.id, fixture.branchB.invoiceDetail.id],
          invoiceIds: [fixture.branchA.invoice.id, fixture.branchB.invoice.id],
          productIds: [fixture.branchA.product.id, fixture.branchB.product.id],
        });
      } else {
        expect(cleanup.removed).to.equal(false);
        expect(cleanup.ids).to.equal(null);
      }
    });
  });

  it("restricts the global expiry sweep to Admin and changes only the two tracked warranties", () => {
    let identities: BranchIdentityPair;

    return cy
      .task<BranchIdentityPair>("admin:warranty-create-branch-db-identities", null, {
        log: false,
      })
      .then((verified) => {
        identities = verified;
        expect(verified.branchA.userId).not.to.equal(verified.branchB.userId);
        expect(verified.branchA.branchId).not.to.equal(verified.branchB.branchId);
        return cy.task<string>("admin:user-role", "branchA", { log: false });
      })
      .then((branchARole) => {
        expect(branchARole).to.equal("Branch");
        return cy.task<string>("admin:user-role", "branchB", { log: false });
      })
      .then((branchBRole) => {
        expect(branchBRole).to.equal("Branch");
        return cy.task<string>("admin:user-role", "admin", { log: false });
      })
      .then((adminRole) => {
        expect(adminRole).to.equal("Admin");
        return cy.task<WarrantyExpiryFixture>("admin:create-warranty-expiry-fixture", null, {
          log: false,
        });
      })
      .then((created) => {
        fixture = created;
        expect(created.branchA.warranty.branchId).to.equal(identities.branchA.branchId);
        expect(created.branchA.warranty.userId).to.equal(identities.branchA.userId);
        expect(created.branchB.warranty.branchId).to.equal(identities.branchB.branchId);
        expect(created.branchB.warranty.userId).to.equal(identities.branchB.userId);
        expect(created.branchA.product.id).not.to.equal(created.branchB.product.id);
        expect(created.branchA.invoice.id).not.to.equal(created.branchB.invoice.id);
        expect(created.branchA.invoiceDetail.id).not.to.equal(created.branchB.invoiceDetail.id);
        expect(created.branchA.warranty.id).not.to.equal(created.branchB.warranty.id);
        return cy.task<BranchIdentityPair>("admin:warranty-create-branch-db-identities", null, {
          log: false,
        });
      })
      .then((verified) => {
        expect(verified).to.deep.equal(identities);
        const ownedFixture = fixture;
        expect(ownedFixture, "created warranty fixture").not.to.equal(undefined);
        if (!ownedFixture) throw new Error("Warranty expiry fixture setup failed");

        return cy
          .task<WarrantyRow[]>("admin:read-warranty-expiry-fixture", null, { log: false })
          .then((warranties) => {
            expect(warranties).to.deep.equal(expectedRows(ownedFixture, "Active"));
          });
      })
      .then(() => {
        const ownedFixture = fixture;
        expect(ownedFixture, "created warranty fixture").not.to.equal(undefined);
        if (!ownedFixture) throw new Error("Warranty expiry fixture setup failed");

        return loginAndVerify("branchA", "Branch", identities.branchA.userId)
          .then(() =>
            cy
              .request<{ message: string }>({
                method: "POST",
                url: "/api/admin/warranty/check-status",
                failOnStatusCode: false,
              })
              .then(({ status }) => {
                expect(status).to.equal(403);
              })
          )
          .then(() =>
            cy
              .task<WarrantyRow[]>("admin:read-warranty-expiry-fixture", null, { log: false })
              .then((warranties) => {
                expect(warranties).to.deep.equal(expectedRows(ownedFixture, "Active"));
              })
          )
          .then(() => loginAndVerify("admin", "Admin"))
          .then(() =>
            cy
              .request<{ updatedCount: number }>({
                method: "POST",
                url: "/api/admin/warranty/check-status",
              })
              .then(({ status, body }) => {
                expect(status).to.equal(200);
                expect(body.updatedCount).to.equal(2);
              })
          )
          .then(() =>
            cy
              .task<WarrantyRow[]>("admin:read-warranty-expiry-fixture", null, { log: false })
              .then((warranties) => {
                expect(warranties).to.deep.equal(expectedRows(ownedFixture, "Expired"));
              })
          );
      });
  });
});
