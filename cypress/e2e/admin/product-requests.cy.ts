export {};

const unavailableResponse = {
  code: "PRODUCT_REQUEST_UNAVAILABLE",
  error: "ثبت درخواست محصول در سامانه فعال نیست. لطفاً با مدیر سیستم تماس بگیرید.",
};

function loginAsBranch() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "branchA", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.clearCookies({ log: false });
    cy.clearLocalStorage({ log: false });
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.intercept("POST", "/api/auth/login").as("branchProductRequestLogin");
    cy.get('input[name="username"]')
      .clear({ log: false })
      .type(username, { delay: 30, log: false })
      .should("have.value", username);
    cy.get('input[name="password"]')
      .clear({ log: false })
      .type(password, { delay: 30, log: false })
      .should(($input) => expect(String($input.val())).to.have.length(password.length));
    cy.get('input[type="submit"]').click();
    cy.wait("@branchProductRequestLogin", { log: false }).then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ role: "Branch", message: "ورود با موفقیت انجام شد" });
    });
    cy.location("pathname", { timeout: 30000 }).should("equal", "/admin/branches/my");
  });
}

describe("branch product-request contract", () => {
  it("reports unavailable until a receiving destination is configured", () => {
    loginAsBranch();
    cy.task<number>("admin:branch-id", "branchA").then((branchId) => {
      cy.request({
        method: "POST",
        url: "/api/admin/contact/product-request",
        failOnStatusCode: false,
        body: {
          productId: 1,
          productName: "QA product with no request receiver",
          quantity: 1,
          message: "QA request must not be reported as delivered",
          targetBranchId: branchId,
          targetBranchName: "Branch A",
        },
      }).then(({ body, status }) => {
        expect(status).to.equal(501);
        expect(body).to.deep.equal(unavailableResponse);
        expect(body).not.to.have.property("success");
        expect(body).not.to.have.property("requestId");
      });
    });
  });
});
