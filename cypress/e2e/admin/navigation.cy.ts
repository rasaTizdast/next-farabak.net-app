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
      cy.get('input[name="username"]').clear({ log: false }).type(username, { log: false });
      cy.get('input[name="password"]').clear({ log: false }).type(password, { log: false });
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      cy.location("pathname", { timeout: 30000 }).should("eq", destination);
    });
}

function dispatchDocumentKey(key: string, shiftKey = false) {
  return cy.document().then((document) => {
    const event = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented, `${key} key is handled by the open sidebar`).to.equal(true);
  });
}

describe("admin and branch navigation", () => {
  beforeEach(blockExternalRequests);

  it("opens the mobile branch menu, wraps keyboard focus, closes with Escape, and navigates back", () => {
    cy.viewport(390, 844);
    loginThroughUi("branchA", "/admin/branches/my");
    cy.get("#admin-sidebar-toggle").click();
    cy.get("#admin-sidebar-toggle").should("have.attr", "aria-expanded", "true");
    cy.get("#main-content").should(($main) => {
      expect(($main[0] as HTMLElement).inert).to.equal(true);
    });
    cy.get("#admin-sidebar nav a").should("have.length", 2);
    cy.get("#admin-sidebar-toggle").focus().should("have.focus");
    dispatchDocumentKey("Tab", true);
    cy.get("#admin-sidebar button").last().should("have.focus");
    cy.get("#admin-sidebar button").last().focus().should("have.focus");
    dispatchDocumentKey("Tab");
    cy.focused().should("have.id", "admin-sidebar-toggle");

    dispatchDocumentKey("Escape");
    cy.get("#admin-sidebar-toggle").should("have.attr", "aria-expanded", "false");
    cy.focused().should("have.id", "admin-sidebar-toggle");
    cy.get("#main-content").should(($main) => {
      expect(($main[0] as HTMLElement).inert).to.equal(false);
    });

    cy.get("#admin-sidebar-toggle").click();
    cy.contains("#admin-sidebar a", "قیمت‌های همکار")
      .should("have.attr", "href", "/admin/branches/my/partner-prices")
      .click();
    cy.location("pathname", { timeout: 15000 }).should("eq", "/admin/branches/my/partner-prices");
    cy.go("back");
    cy.location("pathname").should("eq", "/admin/branches/my");
    cy.go("forward");
    cy.location("pathname").should("eq", "/admin/branches/my/partner-prices");
  });

  it("tracks the active admin link through sidebar navigation and browser history", () => {
    cy.viewport(1440, 1000);
    loginThroughUi("admin", "/admin");
    cy.get("#admin-sidebar").trigger("mouseenter");
    cy.contains("#admin-sidebar a", "گزارش‌ها").click();
    cy.location("pathname").should("eq", "/admin/analytics");
    cy.get('#admin-sidebar a[aria-current="page"]').should("have.attr", "href", "/admin/analytics");
    cy.go("back");
    cy.location("pathname").should("eq", "/admin");
    cy.go("forward");
    cy.location("pathname").should("eq", "/admin/analytics");
  });

  it("keeps branchless and multi-branch identities in the branch navigation", () => {
    for (const role of ["branchless", "multiBranch"]) {
      loginThroughUi(role, "/admin/branches/my");
      cy.get("#admin-sidebar nav a").should("have.length", 2);
      cy.get('#admin-sidebar nav a[href="/admin/branches/my"]').should("exist");
      cy.get('#admin-sidebar nav a[href="/admin/branches/my/partner-prices"]').should("exist");
      cy.request({ method: "POST", url: "/api/auth/logout", log: false });
      cy.visit("/auth/login");
    }
  });
});
