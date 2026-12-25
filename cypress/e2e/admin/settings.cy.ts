export {};

function blockExternalRequests() {
  const origin = Cypress.config("baseUrl")!;
  const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  cy.intercept(
    { url: new RegExp(`^https?://(?!${escaped.replace(/^https?:\/\//, "")}(?:/|$))`) },
    { statusCode: 503, body: "", log: false }
  );
}

function loginThroughUi(role: string, destination: string) {
  return cy
    .task<{ username: string; password: string }>("admin:credentials", role, {
      log: false,
    })
    .then(({ username, password }) => {
      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.intercept("POST", "/api/auth/login").as("settingsLogin");
      cy.get('input[name="username"]').clear({ log: false }).type(username, { log: false });
      cy.get('input[name="password"]').clear({ log: false }).type(password, { log: false });
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      cy.wait("@settingsLogin", { log: false }).its("response.statusCode").should("eq", 200);
      cy.location("pathname", { timeout: 30000 }).should("eq", destination);
    });
}

describe("admin settings with generated accounts", () => {
  beforeEach(blockExternalRequests);

  it("promotes a seeded Public user, demotes it, and restores its original role", () => {
    loginThroughUi("admin", "/admin");
    cy.task<string>("admin:phone-number", "public", { log: false }).then((phoneNumber) => {
      cy.visit("/admin/settings");
      cy.get('input[autocomplete="tel"]').type(phoneNumber, { log: false });
      cy.get("form").eq(1).find('button[type="submit"]').click();
      cy.contains("li", phoneNumber).find('input[type="radio"]').check({ log: false });
      cy.intercept("POST", "/api/admin/users").as("promote");
      cy.contains("button", "تبدیل به ادمین").click();
      cy.wait("@promote", { log: false }).its("response.statusCode").should("eq", 200);
      cy.contains("h2", "لیست ادمین‌ها").parent().should("contain", phoneNumber);

      cy.reload();
      cy.contains("h2", "لیست ادمین‌ها").parent().should("contain", phoneNumber);
      cy.request({ method: "POST", url: "/api/auth/logout", log: false });
      loginThroughUi("public", "/admin");
      cy.request({ url: "/api/admin/users/admins", log: false }).its("status").should("eq", 200);

      cy.request({ method: "POST", url: "/api/auth/logout", log: false });
      loginThroughUi("admin", "/admin");
      cy.visit("/admin/settings");
      cy.contains("li", phoneNumber).contains("button", "تبدیل به کاربر عادی").click();
      cy.get('[role="alertdialog"]').contains("button", "انصراف").click();
      cy.contains("h2", "لیست ادمین‌ها").parent().should("contain", phoneNumber);

      cy.contains("li", phoneNumber).contains("button", "تبدیل به کاربر عادی").click();
      cy.intercept("POST", "/api/admin/users/admins").as("demote");
      cy.get('[role="alertdialog"]').contains("button", "تأیید و ادامه").click();
      cy.wait("@demote", { log: false }).its("response.statusCode").should("eq", 200);
      cy.contains("h2", "لیست ادمین‌ها").parent().should("not.contain", phoneNumber);

      cy.request({ method: "POST", url: "/api/auth/logout", log: false });
      loginThroughUi("public", "/dashboard");
      cy.task<string>("admin:user-role", "public", { log: false }).should("eq", "Public");
      cy.request({
        url: "/api/admin/users/admins",
        failOnStatusCode: false,
        log: false,
      })
        .its("status")
        .should("eq", 403);
    });
  });

  it("rejects self-demotion and keeps the current admin listed", () => {
    loginThroughUi("admin", "/admin");
    cy.task<number>("admin:user-id", "admin2", { log: false }).then((otherAdminId) => {
      cy.request({
        method: "POST",
        url: "/api/admin/users/admins",
        body: { userId: otherAdminId },
        log: false,
      })
        .its("status")
        .should("eq", 200);
    });
    cy.task<number>("admin:user-id", "admin", { log: false }).then((userId) => {
      cy.request({
        method: "POST",
        url: "/api/admin/users/admins",
        body: { userId },
        failOnStatusCode: false,
        log: false,
      }).then((response) => {
        expect(response.status).to.equal(403);
      });
      cy.request({ url: "/api/admin/users/admins", log: false }).then((response) => {
        expect(response.status).to.equal(200);
        expect(response.body).to.have.length(1);
        expect(response.body.some((admin: { UserID: number }) => admin.UserID === userId)).to.equal(
          true
        );
      });
      cy.task<number>("admin:user-id", "admin2", { log: false }).then((otherAdminId) => {
        cy.request({
          method: "POST",
          url: "/api/admin/users",
          body: { userId: otherAdminId },
          log: false,
        })
          .its("status")
          .should("eq", 200);
        cy.task<string>("admin:user-role", "admin2", { log: false }).should("eq", "Admin");
        cy.request({ url: "/api/admin/users/admins", log: false }).then((response) => {
          expect(response.status).to.equal(200);
          expect(response.body).to.have.length(2);
          expect(
            response.body.some((admin: { UserID: number }) => admin.UserID === otherAdminId)
          ).to.equal(true);
        });
      });
    });
  });

  it("clears earlier search results when a later user search is empty", () => {
    loginThroughUi("admin", "/admin");
    cy.task<string>("admin:phone-number", "public", { log: false }).then((phoneNumber) => {
      cy.intercept("GET", "/api/admin/users/admins").as("loadAdminListBeforeSearch");
      cy.visit("/admin/settings");
      cy.wait("@loadAdminListBeforeSearch", { timeout: 15000 })
        .its("response.statusCode")
        .should("eq", 200);
      cy.get('input[autocomplete="tel"]').should("be.visible").and("be.enabled");
      cy.intercept("POST", "/api/admin/users").as("userSearch");
      cy.get('input[autocomplete="tel"]').type(phoneNumber, { log: false });
      cy.get("form").eq(1).find('button[type="submit"]').click();
      cy.wait("@userSearch", { log: false }).then(({ response }) => {
        expect(response?.statusCode).to.equal(200);
        expect(response?.body).to.have.length(1);
        expect(response?.body[0].PhoneNumber).to.equal(phoneNumber);
      });
      cy.contains("li", phoneNumber).should("be.visible");

      cy.get('input[autocomplete="tel"]').clear({ log: false }).type("00000000000", { log: false });
      cy.get("form").eq(1).find('button[type="submit"]').click();
      cy.contains("li", phoneNumber).should("not.exist");
      cy.contains("کاربری با این شماره تلفن یافت نشد.").should("be.visible");
    });
  });

  it("changes a generated account password and verifies old and new login results", () => {
    loginThroughUi("admin", "/admin");
    cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
      log: false,
    }).then(({ username, password }) => {
      const nextPassword = "Admin_E2E_Replacement_2026!";
      cy.visit("/admin/settings");
      cy.intercept("PATCH", "/api/auth/change-password").as("changePassword");
      cy.get('input[autocomplete="current-password"]').type(password, { log: false });
      cy.get('input[autocomplete="new-password"]').first().type(nextPassword, { log: false });
      cy.get('input[autocomplete="new-password"]').last().type(nextPassword, { log: false });
      cy.get("form").first().find('button[type="submit"]').click();
      cy.wait("@changePassword", { log: false }).its("response.statusCode").should("eq", 200);
      cy.location("pathname").should("eq", "/");
      cy.getCookie("accessToken", { log: false }).should("be.null");
      cy.task<number>("admin:record-password-ids", "admin", { log: false }).should("be.gte", 2);

      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.intercept("POST", "/api/auth/login").as("oldPasswordLogin");
      cy.get('input[name="username"]').type(username, { log: false });
      cy.get('input[name="password"]').type(password, { log: false });
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      cy.wait("@oldPasswordLogin", { log: false }).its("response.statusCode").should("eq", 401);
      cy.location("pathname").should("eq", "/auth/login");

      cy.get('input[name="password"]').clear({ log: false }).type(nextPassword, { log: false });
      cy.intercept("POST", "/api/auth/login").as("newPasswordLogin");
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      cy.wait("@newPasswordLogin", { log: false }).its("response.statusCode").should("eq", 200);
      cy.location("pathname", { timeout: 30000 }).should("eq", "/admin");

      cy.task<number>("admin:restore-seeded-password", "admin", { log: false }).should("be.gte", 1);

      cy.request({
        method: "POST",
        url: "/api/auth/login",
        body: { username, password },
        failOnStatusCode: false,
        log: false,
      })
        .its("status")
        .should("eq", 200);
    });
  });
});
