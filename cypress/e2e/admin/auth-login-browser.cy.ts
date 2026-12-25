export {};

type LoginRole = "admin" | "branchA" | "public";
type ExpectedRole = "Admin" | "Branch" | "Public";
type AuthProfile = { userId: number; role: string };

function openLoginForm() {
  return cy
    .visit("/")
    .then(() => cy.clearCookies({ log: false }))
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.visit("/auth/login"))
    .then(() => cy.get('form[data-hydrated="true"]', { timeout: 15000 }).should("exist"));
}

function loginThroughForm(role: LoginRole, expectedRole: ExpectedRole, destination: string) {
  const loginAlias = `${role}Login`;
  return openLoginForm()
    .then(() =>
      cy.task<{ username: string; password: string }>("admin:credentials", role, { log: false })
    )
    .then(({ username, password }) => {
      cy.get('input[name="username"]').type(username, { log: false });
      cy.get('input[name="password"]').type(password, { log: false });
      cy.intercept("POST", "/api/auth/login").as(loginAlias);
      cy.get('[data-testid="submit-button"]').click();

      return cy
        .wait(`@${loginAlias}`, { log: false })
        .then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.body.role).to.equal(expectedRole);
        })
        .then(() => cy.getCookie("accessToken", { log: false }))
        .should((cookie) => {
          expect(cookie).to.not.equal(null);
          expect(cookie?.httpOnly).to.equal(true);
        })
        .then(() => cy.getCookie("refreshToken", { log: false }))
        .should((cookie) => {
          expect(cookie).to.not.equal(null);
          expect(cookie?.httpOnly).to.equal(true);
        })
        .then(() => cy.location("pathname", { timeout: 15000 }).should("eq", destination))
        .then(() => cy.task<number>("admin:user-id", role, { log: false }))
        .then((userId) => verifyLiveProfile(userId, expectedRole).then(() => userId));
    });
}

function verifyLiveProfile(expectedUserId: number, expectedRole: ExpectedRole) {
  return cy
    .request<{ user: AuthProfile | null }>({ url: "/api/auth/profile", log: false })
    .then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.user).to.not.equal(null);
      expect(body.user?.userId).to.equal(expectedUserId);
      expect(body.user?.role).to.equal(expectedRole);
    });
}

describe("database-backed login browser flow", () => {
  beforeEach(() => {
    cy.visit("/");
    cy.clearCookies({ log: false });
    cy.clearLocalStorage({ log: false });
    cy.window({ log: false }).then((window) => window.sessionStorage.clear());
  });

  it("issues database login cookies, refreshes the session and routes each role", () => {
    loginThroughForm("admin", "Admin", "/admin").then((adminId) => {
      cy.getCookie("accessToken", { log: false }).should((cookie) => {
        expect(cookie).to.not.equal(null);
        expect(cookie?.httpOnly).to.equal(true);
      });
      cy.getCookie("refreshToken", { log: false }).then((refreshCookie) => {
        expect(refreshCookie).to.not.equal(null);
        const refreshToken = refreshCookie!.value;

        cy.clearCookie("accessToken", { log: false });
        cy.request({
          method: "POST",
          url: "/api/auth/refresh-token",
          body: {},
          log: false,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.success).to.equal(true);
          expect(body.user?.userId).to.equal(adminId);
          expect(body.user?.role).to.equal("Admin");
          expect(body.accessToken).to.be.a("string");
          expect(body.accessToken).not.to.equal("");

          cy.getCookie("accessToken", { log: false }).should((cookie) => {
            expect(cookie).to.not.equal(null);
            expect(cookie?.httpOnly).to.equal(true);
            expect(cookie?.value).to.equal(body.accessToken);
          });
        });
        cy.getCookie("refreshToken", { log: false }).should((cookie) => {
          expect(cookie?.value).to.equal(refreshToken);
        });
        verifyLiveProfile(adminId, "Admin");

        loginThroughForm("branchA", "Branch", "/admin/branches/my").then((branchId) => {
          loginThroughForm("public", "Public", "/dashboard").then((publicId) => {
            verifyLiveProfile(publicId, "Public");
            expect(branchId).to.be.greaterThan(0);
          });
        });
      });
    });
  });

  it("rejects an incorrect database password without issuing a session", () => {
    openLoginForm()
      .then(() =>
        cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
          log: false,
        })
      )
      .then(({ username }) => {
        cy.get('input[name="username"]').type(username, { log: false });
        cy.get('input[name="password"]').type("WrongPass123", { log: false });
        cy.intercept("POST", "/api/auth/login").as("invalidLogin");
        cy.get('[data-testid="submit-button"]').click();
        cy.wait("@invalidLogin", { log: false }).then(({ response }) => {
          expect(response?.statusCode).to.equal(401);
        });

        cy.get('[role="alert"]').should("be.visible");
        cy.getCookie("accessToken", { log: false }).should("be.null");
        cy.getCookie("refreshToken", { log: false }).should("be.null");
        cy.request<{ user: AuthProfile | null }>({
          url: "/api/auth/profile",
          log: false,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.user).to.equal(null);
        });
        cy.visit("/admin/products");
        cy.location("pathname", { timeout: 15000 }).should("eq", "/auth/login");
      });
  });
});
