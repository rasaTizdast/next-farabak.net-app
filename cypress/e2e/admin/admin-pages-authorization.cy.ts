export {};

type RoleKey = "admin" | "public" | "branchA";
type AuthProfile = { user: { userId: number; role: string } | null };
type PageManagerPayload = {
  rowNames: Array<{
    editorType: string;
    name: string;
    link: string;
    pages: number;
    multiPage: boolean;
  }>;
  subPages: Record<string, unknown>;
};

const expectedRoles = {
  admin: "Admin",
  public: "Public",
  branchA: "Branch",
};
const pagesUrl = "/api/admin/pages";

function request<T = unknown>(url: string, credentials?: { username: string; password: string }) {
  return cy.request<T>({
    method: credentials ? "POST" : "GET",
    url,
    ...(credentials ? { body: credentials } : {}),
    failOnStatusCode: false,
    followRedirect: false,
    retryOnNetworkFailure: false,
    retryOnStatusCodeFailure: false,
    log: false,
  });
}

function clearAuthentication() {
  cy.clearCookies({ log: false });
  cy.clearLocalStorage({ log: false });
  return cy.window({ log: false }).then((win) => win.sessionStorage.clear());
}

function verifyProfile(label: string, expectedUser: AuthProfile["user"]) {
  return request<AuthProfile>("/api/auth/profile").then(({ status, body }) => {
    expect(status, `${label} profile status`).to.equal(200);
    if (expectedUser) {
      expect(body.user, `${label} live seeded profile`).to.include(expectedUser);
    } else {
      expect(body.user, `${label} live profile user`).to.equal(null);
    }
  });
}

function loginAndVerify(account: RoleKey, label: string) {
  const expectedRole = expectedRoles[account];
  return clearAuthentication()
    .then(() => cy.task<number>("admin:user-id", account, { log: false }))
    .then((userId) =>
      cy
        .task<{ username: string; password: string }>("admin:credentials", account, {
          log: false,
        })
        .then((credentials) => request<{ role: string }>("/api/auth/login", credentials))
        .then(({ status, body }) => {
          expect(status, `${label} login status`).to.equal(200);
          expect(body.role, `${label} login role`).to.equal(expectedRole);
          return verifyProfile(label, { userId, role: expectedRole });
        })
    );
}

function expectDenied(label: string, expectedStatus: 401 | 403) {
  return request(pagesUrl).then(({ status, body }) => {
    const bodyText = typeof body === "string" ? body : JSON.stringify(body ?? null);
    expect(status, `${label} GET ${pagesUrl} status, body ${bodyText}`).to.equal(expectedStatus);
    expect(bodyText, `${label} denial body`).not.to.include("rowNames");
    expect(bodyText, `${label} denial body`).not.to.include("subPages");
  });
}

function expectPageManagerPayload() {
  return request<PageManagerPayload>(pagesUrl).then(({ status, body }) => {
    expect(status, `Admin GET ${pagesUrl} status, body ${JSON.stringify(body)}`).to.equal(200);
    expect(body, "page-manager payload").to.be.an("object");
    expect(body.rowNames, "page-manager rows").to.be.an("array");
    expect(
      body.rowNames.map(({ editorType }) => editorType),
      "page-manager editor types"
    ).to.include.members([
      "landingPage",
      "blog",
      "member",
      "project",
      "activity",
      "contact",
      "faq",
    ]);
    for (const row of body.rowNames) {
      expect(row.name, `${row.editorType} name`).to.be.a("string").and.have.length.above(0);
      expect(row.link, `${row.editorType} link`).to.be.a("string").and.match(/^\//);
      expect(row.pages, `${row.editorType} page count`).to.be.a("number").and.be.at.least(0);
      expect(row.multiPage, `${row.editorType} multiple pages flag`).to.be.a("boolean");
    }

    expect(body.subPages, "page-manager subpages").to.be.an("object");
    for (const path of ["/support/blog", "/about-us/members", "/about-us/projects"]) {
      expect(body.subPages[path], `${path} subpage collection`).to.be.an("array");
    }
  });
}

describe("Admin page-manager authorization over same-origin HTTP", () => {
  it("serves page-manager metadata only to the seeded Admin account", () => {
    cy.visit("/", { retryOnNetworkFailure: false, retryOnStatusCodeFailure: false });

    return clearAuthentication()
      .then(() => verifyProfile("Anonymous", null))
      .then(() => expectDenied("Anonymous", 401))
      .then(() => loginAndVerify("public", "Public"))
      .then(() => expectDenied("Public", 403))
      .then(() => loginAndVerify("branchA", "Branch A"))
      .then(() => expectDenied("Branch A", 403))
      .then(() => loginAndVerify("admin", "Admin"))
      .then(() => expectPageManagerPayload());
  });
});
