export {};

type RoleKey = "admin" | "branchA";
type ProductPaginationFixture = {
  suffix: string;
  categoryId: number;
  categorySlug: string;
  targetType: string;
  productIds: number[];
};
type ProductPage = {
  data: Array<{ ProductId: number; Type: string }>;
  pagination: {
    totalCount: number;
    currentPage: number;
    totalPages: number;
    hasNextPage: boolean;
  };
};

let fixture: ProductPaginationFixture | null = null;

function loginAs(role: RoleKey) {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()))
    .then(() => cy.task<{ username: string; password: string }>("admin:credentials", role))
    .then((credentials) =>
      cy.request<{ role: string }>({
        method: "POST",
        url: "/api/auth/login",
        body: credentials,
        log: false,
      })
    )
    .then(({ body }) => {
      expect(body.role).to.equal(role === "admin" ? "Admin" : "Branch");
    });
}

function verifyPartnerPricePage(role: RoleKey, pathname: string) {
  cy.intercept("GET", "/api/admin/products?*").as("partnerPriceProducts");
  return loginAs(role)
    .then(() => cy.visit(pathname))
    .then(() => {
      expect(fixture).not.to.equal(null);
      cy.get('input[name="product-search"]', { timeout: 30000 })
        .should("be.visible")
        .type(fixture!.targetType);
      cy.get("tbody", { timeout: 30000 }).contains("tr", fixture!.targetType).should("be.visible");
      cy.get("@partnerPriceProducts.all").should((requests) => {
        const pages = requests.map((interception: { request: { url: string } }) =>
          new URL(interception.request.url).searchParams.get("page")
        );
        expect(pages).to.include("1");
        expect(pages).to.include("2");
      });
    });
}

describe("partner price catalog pagination", () => {
  before(() => {
    return cy
      .task<ProductPaginationFixture>("admin:product-pagination-create", null)
      .then((created) => {
        fixture = created;
      });
  });

  after(() => {
    if (!fixture) return;
    return cy
      .task<{ deletedProducts: number; deletedCategories: number }>(
        "admin:product-pagination-cleanup",
        fixture
      )
      .then(({ deletedProducts, deletedCategories }) => {
        expect(deletedProducts).to.equal(501);
        expect(deletedCategories).to.equal(1);
        fixture = null;
      });
  });

  it("loads and exposes products beyond the first 500 to Branch and Admin", () => {
    cy.visit("/", { retryOnNetworkFailure: false, retryOnStatusCodeFailure: false });

    return loginAs("branchA")
      .then(() =>
        cy.request<ProductPage>(
          `/api/admin/products?category=${fixture!.categoryId}&page=1&limit=500`
        )
      )
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.pagination.totalCount).to.equal(501);
        expect(body.pagination.totalPages).to.equal(2);
        expect(body.data.some(({ Type }) => Type === fixture!.targetType)).to.equal(false);
        return cy.request<ProductPage>(
          `/api/admin/products?category=${fixture!.categoryId}&page=2&limit=500`
        );
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.pagination.currentPage).to.equal(2);
        expect(body.data.map(({ Type }) => Type)).to.deep.equal([fixture!.targetType]);
        return verifyPartnerPricePage("branchA", "/admin/branches/my/partner-prices");
      })
      .then(() => verifyPartnerPricePage("admin", "/admin/partner-prices"));
  });
});
