export {};

const yearMonth = "40512";
const unownedBranchCode = "E2EUNOWNED";

function loginAs(role: "admin" | "branchA" | "public") {
  const expectedRole = role === "admin" ? "Admin" : role === "public" ? "Public" : "Branch";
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
          log: false,
        })
        .then(({ status }) => {
          expect(status).to.equal(200);
          return cy.request<{ user: { role: string } }>({
            url: "/api/auth/profile",
            log: false,
          });
        })
        .then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.user.role).to.equal(expectedRole);
        })
    );
}

function expectGeneratedCode(code: string, branchCode: string) {
  expect(code).to.be.a("string").and.not.equal("");
  expect(code.startsWith(`${branchCode}-${yearMonth}-`)).to.equal(true);
}

describe("warranty code generation identity and batch limits over HTTP", () => {
  it("rejects a Branch single-code request with an unowned prefix", () => {
    cy.task<string>("admin:branch-code", "branchA", { log: false }).then((ownCode) => {
      expect(unownedBranchCode).not.to.equal(ownCode);
      loginAs("branchA");
      cy.request({
        method: "POST",
        url: "/api/admin/warranty/generate",
        body: { branchCode: unownedBranchCode, yearMonth },
        failOnStatusCode: false,
        log: false,
      })
        .its("status")
        .should("eq", 403);
    });
  });

  it("rejects a Branch batch request with an unowned prefix", () => {
    cy.task<string>("admin:branch-code", "branchA", { log: false }).then((ownCode) => {
      expect(unownedBranchCode).not.to.equal(ownCode);
      loginAs("branchA");
      cy.request({
        method: "POST",
        url: "/api/admin/warranty/generate-batch",
        body: { branchCode: unownedBranchCode, yearMonth, count: 2 },
        failOnStatusCode: false,
        log: false,
      })
        .its("status")
        .should("eq", 403);
    });
  });

  it("allows a Branch to generate a single code with its own prefix", () => {
    cy.task<string>("admin:branch-code", "branchA", { log: false }).then((ownCode) => {
      loginAs("branchA");
      cy.request<{ warrantyCode: string }>({
        method: "POST",
        url: "/api/admin/warranty/generate",
        body: { branchCode: ownCode, yearMonth },
        log: false,
      }).then(({ status, body }) => {
        expect(status).to.equal(200);
        expectGeneratedCode(body.warrantyCode, ownCode);
      });
    });
  });

  it("caps Branch batch generation at 100 distinct codes", () => {
    cy.task<string>("admin:branch-code", "branchA", { log: false }).then((ownCode) => {
      loginAs("branchA");
      cy.wrap([100, 101], { log: false }).each((count) => {
        cy.request<{ warrantyCodes: string[] }>({
          method: "POST",
          url: "/api/admin/warranty/generate-batch",
          body: { branchCode: ownCode, yearMonth, count },
          log: false,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.warrantyCodes).to.have.length(100);
          expect(new Set(body.warrantyCodes).size).to.equal(100);
          body.warrantyCodes.forEach((code) => expectGeneratedCode(code, ownCode));
        });
      });
    });
  });

  it("allows Admin to generate a code using a selected Branch prefix", () => {
    cy.task<string>("admin:branch-code", "branchB", { log: false }).then((branchCode) => {
      loginAs("admin");
      cy.request<{ warrantyCode: string }>({
        method: "POST",
        url: "/api/admin/warranty/generate",
        body: { branchCode, yearMonth },
        log: false,
      }).then(({ status, body }) => {
        expect(status).to.equal(200);
        expectGeneratedCode(body.warrantyCode, branchCode);
      });
    });
  });

  it("denies Public from single and batch code generation", () => {
    cy.task<string>("admin:branch-code", "branchA", { log: false }).then((branchCode) => {
      loginAs("public");
      cy.request({
        method: "POST",
        url: "/api/admin/warranty/generate",
        body: { branchCode, yearMonth },
        failOnStatusCode: false,
        log: false,
      })
        .its("status")
        .should("eq", 401);
      cy.request({
        method: "POST",
        url: "/api/admin/warranty/generate-batch",
        body: { branchCode, yearMonth, count: 2 },
        failOnStatusCode: false,
        log: false,
      })
        .its("status")
        .should("eq", 401);
    });
  });
});
