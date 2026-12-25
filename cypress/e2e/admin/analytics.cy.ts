export {};

describe("admin analytics destination", () => {
  beforeEach(() => {
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  it("shows an unavailable state when no analytics destination is configured", () => {
    cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
      log: false,
    }).then(({ username, password }) => {
      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.get('input[name="username"]').type(username, { log: false });
      cy.get('input[name="password"]').type(password, { log: false });
      cy.intercept("POST", "/api/auth/login").as("analyticsLogin");
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      cy.wait("@analyticsLogin", { log: false }).its("response.statusCode").should("eq", 200);
    });

    cy.visit("/admin/analytics");
    cy.location("pathname").should("eq", "/admin/analytics");
    cy.get("h1").should("have.text", "تحلیل وبسایت شما");
    cy.contains("پیوند پنل تحلیلی تنظیم نشده است.").should("be.visible");
    cy.contains("a", "مشاهده تحلیل‌های دقیق‌تر").should("not.exist");
  });
});
