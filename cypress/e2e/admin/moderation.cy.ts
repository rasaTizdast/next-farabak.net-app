export {};

type AdminCommentPage = {
  comments: unknown[];
  nextCursor: number | null;
};

function loginAs(role: "admin" | "branchA") {
  const expectedRole = role === "admin" ? "Admin" : "Branch";
  cy.clearCookies({ log: false });
  cy.clearLocalStorage({ log: false });
  return cy
    .task<{ username: string; password: string }>("admin:credentials", role, {
      log: false,
    })
    .then(({ username, password }) => {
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
      cy.intercept("POST", "/api/auth/login").as(`${role}Login`);
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      return cy
        .wait(`@${role}Login`, { log: false })
        .then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.body.role).to.equal(expectedRole);
        })
        .then(() => cy.getCookie("accessToken", { log: false }).should("exist"))
        .then(() => cy.request<{ user: { role: string } | null }>({ url: "/api/auth/profile" }))
        .then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.user?.role).to.equal(expectedRole);
        });
    });
}

describe("admin comment moderation queue", () => {
  beforeEach(() => {
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  it("shows an empty queue only to Admin and applies status filters", () => {
    cy.request({ url: "/api/admin/comments", failOnStatusCode: false }).then(({ body, status }) => {
      expect(status).to.equal(401);
      expect(JSON.stringify(body)).not.to.include('"comments"');
    });

    loginAs("branchA");
    cy.request({ url: "/api/admin/comments", failOnStatusCode: false }).then(({ body, status }) => {
      expect(status).to.equal(403);
      expect(JSON.stringify(body)).not.to.include('"comments"');
    });

    loginAs("admin");
    cy.intercept("GET", "/api/admin/comments*").as("loadComments");
    cy.visit("/admin/comments");
    cy.wait("@loadComments").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      expect(response?.body as AdminCommentPage).to.deep.equal({ comments: [], nextCursor: null });
    });
    cy.contains("دیدگاهی پیدا نشد.").should("be.visible");

    cy.get("select").first().select("PENDING");
    cy.wait("@loadComments").then(({ request, response }) => {
      expect(new URL(request.url).searchParams.get("status")).to.equal("PENDING");
      expect(response?.statusCode).to.equal(200);
      expect(response?.body as AdminCommentPage).to.deep.equal({ comments: [], nextCursor: null });
    });
    cy.location("search").should("include", "status=PENDING");

    cy.get("select").eq(1).select("blog");
    cy.wait("@loadComments").then(({ request, response }) => {
      const query = new URL(request.url).searchParams;
      expect(query.get("status")).to.equal("PENDING");
      expect(query.get("targetType")).to.equal("blog");
      expect(response?.statusCode).to.equal(200);
      expect(response?.body as AdminCommentPage).to.deep.equal({ comments: [], nextCursor: null });
    });
    cy.location("search").should("include", "status=PENDING").and("include", "targetType=blog");
  });
});
