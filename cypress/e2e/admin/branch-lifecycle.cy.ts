export {};

type Role = "admin" | "public";
type ExpectedRole = "Admin" | "Branch" | "Public";
type Profile = { user: { role: string; userId: number } };
type BranchRow = {
  branchid: number;
  UserID: number;
  name: string;
  location: string | null;
  productCount: number;
  totalQuantity: number;
};

let branchId = 0;
let ownerId = 0;
let branchName = "";
let location = "";

function loginAs(role: Role, expectedRole: ExpectedRole = role === "admin" ? "Admin" : "Public") {
  const loginAlias = `branch_lifecycle_login_${role}_${crypto.randomUUID()}`;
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
          return cy.getCookie("accessToken", { log: false }).should("exist");
        })
        .then(() => cy.request<Profile>({ url: "/api/auth/profile", log: false }))
        .then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.user.role).to.equal(expectedRole);
        });
    });
}

function readBranches() {
  return cy.request<{ data: BranchRow[] }>({ url: "/api/admin/branches?page=1&limit=100" });
}

function deleteOwnedEmptyBranch() {
  if (!branchId) return cy.wrap(null, { log: false });

  return readBranches().then(({ status, body }) => {
    expect(status).to.equal(200);
    const row = body.data.find((item) => item.branchid === branchId);
    if (!row) {
      branchId = 0;
      return null;
    }

    expect(row).to.include({ UserID: ownerId, name: branchName, location });
    expect(row).to.include({ productCount: 0, totalQuantity: 0 });
    return cy
      .request({
        method: "DELETE",
        url: `/api/admin/branches/${branchId}`,
        failOnStatusCode: false,
      })
      .then(({ status: deleteStatus }) => {
        expect(deleteStatus).to.equal(200);
        return readBranches();
      })
      .then(({ status, body: refreshed }) => {
        expect(status).to.equal(200);
        expect(refreshed.data.some((item) => item.branchid === branchId)).to.equal(false);
        branchId = 0;
        return null;
      });
  });
}

describe("Admin branch lifecycle and owner role", () => {
  beforeEach(() => {
    branchId = 0;
    ownerId = 0;
    branchName = "";
    location = "";
  });

  afterEach(() => {
    if (!branchId) return;
    return loginAs("admin")
      .then(() => deleteOwnedEmptyBranch())
      .then(() => loginAs("public"));
  });

  it("creates an exact empty branch, promotes its owner, then deletes it and restores Public", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    branchName = `QA lifecycle ${suffix}`;
    location = `Q${suffix.slice(0, 4)}`;

    return cy
      .task<number>("admin:user-id", "public")
      .then((userId) => {
        ownerId = userId;
        return loginAs("public");
      })
      .then(() => loginAs("admin"))
      .then(() => readBranches())
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.data.some((branch) => branch.UserID === ownerId)).to.equal(false);
      })
      .then(() =>
        cy.request<{ branchid: number; UserID: number; name: string; location: string }>({
          method: "POST",
          url: "/api/admin/branches",
          body: { userId: ownerId, name: branchName, location },
          failOnStatusCode: false,
        })
      )
      .then(({ status, body }) => {
        if (Number.isSafeInteger(body.branchid) && body.branchid > 0) branchId = body.branchid;
        expect(status).to.equal(201);
        expect(body).to.include({ UserID: ownerId, name: branchName, location });
        expect(branchId).to.be.greaterThan(0);
        return readBranches();
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.data.find((branch) => branch.branchid === branchId)).to.include({
          UserID: ownerId,
          name: branchName,
          location,
          productCount: 0,
          totalQuantity: 0,
        });
        return loginAs("public", "Branch");
      })
      .then(() =>
        cy.request<Profile>({ url: "/api/auth/profile", log: false }).then(({ body }) => {
          expect(body.user.role).to.equal("Branch");
        })
      )
      .then(() => loginAs("admin"))
      .then(() =>
        cy.request({
          method: "DELETE",
          url: `/api/admin/branches/${branchId}`,
          failOnStatusCode: false,
        })
      )
      .then(({ status }) => {
        expect(status).to.equal(200);
        return readBranches();
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.data.some((branch) => branch.branchid === branchId)).to.equal(false);
        branchId = 0;
        return loginAs("public");
      })
      .then(() =>
        cy.request<Profile>({ url: "/api/auth/profile", log: false }).then(({ body }) => {
          expect(body.user.role).to.equal("Public");
        })
      );
  });
});
