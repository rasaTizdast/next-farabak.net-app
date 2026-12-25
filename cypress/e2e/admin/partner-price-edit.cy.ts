export {};

type RoleKey = "admin" | "branchA";
type ProductPaginationFixture = {
  categoryId: number;
  targetType: string;
  productIds: number[];
  targetProductId?: number;
};
type ProductPage = {
  data: Array<{
    ProductId: number;
    Type: string;
    Partner_Price: string | null;
  }>;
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
    .then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.role).to.equal(role === "admin" ? "Admin" : "Branch");
    });
}

function productPageUrl() {
  if (!fixture) throw new Error("Partner-price fixture was not created");
  return `/api/admin/products?category=${fixture.categoryId}&page=2&limit=500`;
}

function readTargetProduct() {
  if (!fixture) throw new Error("Partner-price fixture was not created");
  return cy.request<ProductPage>(productPageUrl()).then(({ status, body }) => {
    expect(status, "product pagination read status").to.equal(200);
    const matches = body.data.filter((product) => product.Type === fixture!.targetType);
    expect(matches, "unique target product on page 2").to.have.length(1);
    const product = matches[0];
    expect(fixture!.productIds, "target belongs to the exact test fixture").to.include(
      product.ProductId
    );
    fixture!.targetProductId = product.ProductId;
    return product;
  });
}

function readPersistedPartnerPrice(expected: string) {
  if (!fixture?.targetProductId) throw new Error("Exact target product ID was not captured");
  return cy.request<ProductPage>(productPageUrl()).then(({ status, body }) => {
    expect(status, "independent product read status").to.equal(200);
    const matches = body.data.filter((product) => product.ProductId === fixture!.targetProductId);
    expect(matches, "exact target product readback").to.have.length(1);
    expect(matches[0].Type, "exact target product identity").to.equal(fixture!.targetType);
    expect(matches[0].Partner_Price ?? "", "persisted partner price").to.equal(expected);
    return null;
  });
}

function openTargetPriceRow(pathname: string) {
  if (!fixture?.targetProductId) throw new Error("Exact target product ID was not captured");
  return cy
    .visit(pathname)
    .then(() =>
      cy
        .get('input[name="product-search"]', { timeout: 30000 })
        .should("be.visible")
        .type(fixture!.targetType)
    )
    .then(() =>
      cy.contains("tbody tr", fixture!.targetType, { timeout: 30000 }).should("be.visible")
    );
}

function savePartnerPrice(value: string, expectedResponseValue: string) {
  if (!fixture?.targetProductId) throw new Error("Exact target product ID was not captured");
  const inputSelector = `input[name="partner-price-${fixture.targetProductId}"]`;
  return cy
    .get(inputSelector)
    .clear()
    .should("have.value", "")
    .then(() => {
      if (value === "") {
        return cy.get(inputSelector).should("have.value", "");
      }
      return cy.get(inputSelector).type(value).should("have.value", value);
    })
    .then(() =>
      cy
        .get(`button[aria-label="ذخیره قیمت برای ${fixture!.targetType}"]`)
        .should("be.enabled")
        .click()
    )
    .then(() => cy.wait<unknown, { ProductId: number; Partner_Price: string }>("@partnerPriceSave"))
    .then(({ request, response }) => {
      expect(request.body).to.deep.equal({ Partner_Price: value });
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({
        ProductId: fixture!.targetProductId,
        Partner_Price: expectedResponseValue,
      });
      return null;
    });
}

describe("partner-price edit persistence and Branch read-only access", () => {
  before(() =>
    cy.task<ProductPaginationFixture>("admin:product-pagination-create", null).then((created) => {
      fixture = created;
    })
  );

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

  it("persists Admin edits and clears while Branch remains read-only", () => {
    cy.intercept("PATCH", "/api/admin/products/*").as("partnerPriceSave");
    cy.visit("/", { retryOnNetworkFailure: false, retryOnStatusCodeFailure: false });

    return loginAs("admin")
      .then(() => readTargetProduct())
      .then((product) => {
        expect(product.Partner_Price).to.equal("5");
        return openTargetPriceRow("/admin/partner-prices");
      })
      .then(() => savePartnerPrice("12.75", "12.75"))
      .then(() => readPersistedPartnerPrice("12.75"))
      .then(() => loginAs("branchA"))
      .then(() => openTargetPriceRow("/admin/branches/my/partner-prices"))
      .then(() => {
        expect(fixture?.targetProductId).to.be.a("number");
        cy.get(`input[name="partner-price-${fixture!.targetProductId}"]`).should("not.exist");
        return cy.request({
          method: "PATCH",
          url: `/api/admin/products/${fixture!.targetProductId}`,
          body: { Partner_Price: "999.99" },
          failOnStatusCode: false,
          log: false,
        });
      })
      .then(({ status }) => {
        expect(status, "Branch cannot change partner price").to.equal(401);
        return readPersistedPartnerPrice("12.75");
      })
      .then(() => loginAs("admin"))
      .then(() => openTargetPriceRow("/admin/partner-prices"))
      .then(() => savePartnerPrice("", ""))
      .then(() => readPersistedPartnerPrice(""))
      .then(() => loginAs("branchA"))
      .then(() => openTargetPriceRow("/admin/branches/my/partner-prices"))
      .then(() => {
        cy.contains("tbody tr", fixture!.targetType).should("contain.text", "بدون قیمت");
        return cy
          .get(`input[name="partner-price-${fixture!.targetProductId}"]`)
          .should("not.exist");
      });
  });
});
