describe("isolated admin login", () => {
  beforeEach(() => {
    const origin = Cypress.config("baseUrl")!;
    const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${escaped.replace(/^https?:\/\//, "")}(?:/|$))`) },
      {
        statusCode: 503,
        body: "",
        log: false,
      }
    );
  });
  const roles = [
    ["admin", "/admin"],
    ["admin2", "/admin"],
    ["branchA", "/admin/branches/my"],
    ["branchB", "/admin/branches/my"],
    ["branchless", "/admin/branches/my"],
    ["multiBranch", "/admin/branches/my"],
    ["public", "/dashboard"],
  ] as const;
  const protectedRoutes = [
    "/admin",
    "/admin/products",
    "/admin/partner-prices",
    "/admin/products/categories",
    "/admin/pages",
    "/admin/comments",
    "/admin/analytics",
    "/admin/branches",
    "/admin/warehouses",
    "/admin/invoices",
    "/admin/contact-submissions",
    "/admin/settings",
    "/admin/branches/my",
    "/admin/branches/my/partner-prices",
    "/dashboard",
  ];

  function signInThroughUi(role: string, destination: string) {
    return cy
      .task<{ username: string; password: string }>("admin:credentials", role, { log: false })
      .then(({ username, password }) => {
        cy.visit("/auth/login");
        cy.get("form").should("have.attr", "data-hydrated", "true");
        cy.get('input[name="username"]').clear({ log: false }).type(username, {
          delay: 30,
          log: false,
        });
        cy.get('input[name="password"]').clear({ log: false }).type(password, {
          delay: 30,
          log: false,
        });
        cy.get('input[name="username"]').should(($input) => {
          expect($input.val() === username, "username field matches its fixture").to.equal(true);
        });
        cy.get('input[name="password"]').should(($input) => {
          expect($input.val() === password, "password field matches its fixture").to.equal(true);
        });
        cy.get('input[type="submit"]').click();
        cy.location("pathname", { timeout: 30000 }).should("eq", destination);
      });
  }

  for (const [role, destination] of roles) {
    it(`signs in ${role} using the real login form`, () => {
      cy.task<{ username: string; password: string }>("admin:credentials", role, {
        log: false,
      }).then(({ username, password }) => {
        cy.visit("/auth/login");
        cy.get("form").should("have.attr", "data-hydrated", "true");
        cy.intercept("POST", "/api/auth/login", (request) => {
          const submitted = request.body.username;
          const diagnosis =
            typeof submitted === "string"
              ? `length ${submitted.length}/${username.length}; submitted is suffix: ${username.endsWith(submitted)}; submitted contains fixture: ${submitted.includes(username)}`
              : `type ${typeof submitted}`;
          expect(
            submitted === username,
            `submitted username matches fixture (${diagnosis})`
          ).to.equal(true);
          expect(request.body.password === password, "submitted password matches fixture").to.equal(
            true
          );
        }).as("login");
        cy.get('input[name="username"]')
          .clear({ log: false })
          .type(username, { delay: 30, log: false })
          .should(($input) => {
            const value = $input.val();
            const missing = [];
            let cursor = 0;
            if (typeof value === "string") {
              for (let index = 0; index < username.length; index++) {
                if (username[index] === value[cursor]) cursor++;
                else missing.push(index);
              }
            }
            const details =
              typeof value === "string"
                ? `length ${value.length}/${username.length}; exact ${value === username}; expected indices omitted ${missing.join(",")}`
                : `type ${typeof value}`;
            expect(value === username, `username after typing (${details})`).to.equal(true);
          });
        cy.get('input[name="password"]')
          .clear({ log: false })
          .type(password, { delay: 30, log: false });
        cy.get('input[name="username"]').should(($input) => {
          const value = $input.val();
          const details =
            typeof value === "string"
              ? `length ${value.length}/${username.length}; exact ${value === username}`
              : `type ${typeof value}`;
          expect(value === username, `username field is complete (${details})`).to.equal(true);
        });
        cy.get('input[name="password"]').should(($input) => {
          expect($input.val() === password, "password field is complete").to.equal(true);
        });
        cy.get('input[type="submit"], button[type="submit"]').first().click();
        cy.wait("@login", { log: false }).its("response.statusCode").should("eq", 200);
        cy.getCookie("accessToken", { log: false }).then((cookie) => {
          expect(cookie?.httpOnly).to.equal(true);
        });
        cy.location("pathname", { timeout: 30000 }).should("eq", destination);
        cy.request({ url: "/api/admin/warehouses", failOnStatusCode: false, log: false })
          .its("status")
          .should("eq", role === "admin" || role === "admin2" ? 200 : 403);
      });
    });
  }

  it("redirects anonymous requests from every protected page and API", () => {
    for (const route of protectedRoutes) {
      cy.visit(route);
      cy.location("pathname").should("eq", "/auth/login");
    }

    cy.request({ url: "/api/admin/warehouses", failOnStatusCode: false, log: false })
      .its("status")
      .should("eq", 401);
    cy.task<string>("admin:user-role", "public", { log: false }).then((originalRole) => {
      cy.task<number>("admin:user-id", "public", { log: false }).then((userId) => {
        cy.request({
          method: "POST",
          url: "/api/admin/users",
          body: { userId },
          failOnStatusCode: false,
          log: false,
        }).then((response) => {
          expect(response.status).to.equal(401);
          cy.task<string>("admin:user-role", "public", { log: false }).should(
            "equal",
            originalRole
          );
        });
      });
    });
  });

  for (const role of ["public", "branchA", "branchB", "branchless", "multiBranch"] as const) {
    it(`${role} cannot promote a seeded user through the protected mutation API`, () => {
      const destination = role === "public" ? "/dashboard" : "/admin/branches/my";
      signInThroughUi(role, destination);
      cy.task<string>("admin:user-role", "public", { log: false }).then((originalRole) => {
        cy.task<number>("admin:user-id", "public", { log: false }).then((userId) => {
          cy.request({
            method: "POST",
            url: "/api/admin/users",
            body: { userId },
            failOnStatusCode: false,
            log: false,
          }).then((response) => {
            expect(response.status).to.equal(403);
            cy.task<string>("admin:user-role", "public", { log: false }).should(
              "equal",
              originalRole
            );
          });
        });
      });
    });
  }

  it("Branch A reads only its own branch and cannot edit it", () => {
    signInThroughUi("branchA", "/admin/branches/my");
    cy.task<number>("admin:branch-id", "branchA", { log: false }).then((ownBranchId) => {
      cy.request({
        url: `/api/admin/branches/${ownBranchId}`,
        failOnStatusCode: false,
        log: false,
      }).then((response) => {
        expect(response.status).to.equal(200);
        expect(response.body.branchid).to.equal(ownBranchId);
        const originalName = response.body.name;

        cy.request({
          method: "PUT",
          url: `/api/admin/branches/${ownBranchId}`,
          body: { name: "qa_unauthorized_branch_edit", location: "blocked" },
          failOnStatusCode: false,
          log: false,
        })
          .its("status")
          .should("eq", 403);

        cy.request({
          url: `/api/admin/branches/${ownBranchId}`,
          failOnStatusCode: false,
          log: false,
        }).then((after) => {
          expect(after.status).to.equal(200);
          expect(after.body.name).to.equal(originalName);
        });
      });
    });

    cy.task<number>("admin:branch-id", "branchB", { log: false }).then((foreignBranchId) => {
      cy.request({
        url: `/api/admin/branches/${foreignBranchId}`,
        failOnStatusCode: false,
        log: false,
      }).then((response) => {
        expect(response.status).to.equal(403);
        expect(response.body).not.to.have.property("branchid");
      });
    });
  });

  it("keeps Branch permissions when the access cookie is missing and refresh succeeds", () => {
    signInThroughUi("branchA", "/admin/branches/my");
    cy.getCookie("refreshToken", { log: false }).should("exist");
    cy.clearCookie("accessToken", { log: false });
    cy.visit("/admin/products");
    cy.location("pathname").should("eq", "/admin/branches/my");
    cy.getCookie("accessToken", { log: false }).then((cookie) => {
      expect(cookie?.httpOnly).to.equal(true);
    });
    cy.request({ url: "/api/admin/warehouses", failOnStatusCode: false, log: false })
      .its("status")
      .should("eq", 403);
  });

  it("keeps Public permissions when an invalid access cookie is refreshed", () => {
    signInThroughUi("public", "/dashboard");
    cy.getCookie("refreshToken", { log: false }).should("exist");
    cy.setCookie("accessToken", "invalid-test-access-token", { httpOnly: true, log: false });
    cy.visit("/admin/products");
    cy.location("pathname").should("eq", "/dashboard");
    cy.getCookie("accessToken", { log: false }).then((cookie) => {
      expect(cookie?.httpOnly).to.equal(true);
    });
    cy.request({ url: "/api/admin/warehouses", failOnStatusCode: false, log: false })
      .its("status")
      .should("eq", 403);
  });

  it("keeps Branch permissions when an expired access cookie is refreshed", () => {
    signInThroughUi("branchA", "/admin/branches/my");
    cy.getCookie("refreshToken", { log: false }).should("exist");
    cy.task<string>("admin:expired-access-token", "branchA", { log: false }).then((token) => {
      cy.setCookie("accessToken", token, { httpOnly: true, log: false });
    });
    cy.visit("/admin/products");
    cy.location("pathname").should("eq", "/admin/branches/my");
    cy.getCookie("accessToken", { log: false }).then((cookie) => {
      expect(cookie?.httpOnly).to.equal(true);
    });
    cy.request({ url: "/api/admin/warehouses", failOnStatusCode: false, log: false })
      .its("status")
      .should("eq", 403);
  });

  it("logout clears both cookies and blocks a protected reload", () => {
    signInThroughUi("admin", "/admin");
    cy.intercept("POST", "/api/auth/logout").as("logout");
    cy.get("#admin-sidebar").trigger("mouseenter");
    cy.contains("#admin-sidebar button", "خروج").click();
    cy.wait("@logout", { log: false }).its("response.statusCode").should("eq", 200);
    cy.location("pathname").should("eq", "/");
    cy.getCookie("accessToken", { log: false }).should("be.null");
    cy.getCookie("refreshToken", { log: false }).should("be.null");
    cy.request({ url: "/api/admin/warehouses", failOnStatusCode: false, log: false })
      .its("status")
      .should("eq", 401);
    cy.visit("/admin");
    cy.location("pathname").should("eq", "/auth/login");
  });
});
