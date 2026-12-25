export {};

type RoleKey = "admin" | "public" | "branchA" | "branchB";
type RoleName = "Admin" | "Public" | "Branch";
type AuthProfile = { user: { userId: number; role: string } | null };
type BranchIdentity = { userId: number; branchId: number };
type BranchIdentityPair = { branchA: BranchIdentity; branchB: BranchIdentity };
type BranchRecord = { branchid: number; name: string; location: string };
type CategoryIndexRow = {
  CategoryID: number;
  Name: string;
  Slug: string;
  Subcategories: Array<{
    CategoryContentId: number | string;
    CategoryID: number;
    Name: string;
    Slug: string;
  }>;
};
type ProductBySlug = { ProductId: number; Type: string; productSlug: string };
type BranchProduct = {
  branchproductid: number;
  branchid: number;
  ProductId: number;
  quantity: number;
  Type: string;
};
type InvoiceHeader = {
  Invoiceid: number;
  FactorGuid: string;
  Fullname: string;
  Phonenumber: string;
  UserId: number;
  TotalAmount: number;
  Checked: boolean;
  Date: string | null;
};
type InvoiceLine = {
  Invoice_Details: number;
  ProductId: number;
  quantity: number;
  price: number;
  total_price: number;
  Name?: string;
  Type?: string;
};
type BranchInvoice = InvoiceHeader & { details: InvoiceLine[] };
type AdminInvoice = InvoiceHeader & { Invoice_Details: InvoiceLine[] };
type ApiResult = {
  status: number | null;
  bodyText: string;
  contentType: string;
  transportError: string | null;
};
type TestFixture = {
  branchAId: number;
  branchAUserId: number;
  branchBId: number;
  branchBUserId: number;
  branchProductId: number;
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  customerName: string;
  customerPhone: string;
  expectedDate: string;
  invoiceId: number;
  productId: number;
  productName: string;
  productSlug: string;
  subcategoryId: number;
  subcategoryName: string;
  subcategorySlug: string;
};

const startingQuantity = 5;
const saleQuantity = 2;
const expectedQuantity = startingQuantity - saleQuantity;
const unitPrice = 246_912;

const fixture: TestFixture = {
  branchAId: 0,
  branchAUserId: 0,
  branchBId: 0,
  branchBUserId: 0,
  branchProductId: 0,
  categoryId: 0,
  categoryName: "",
  categorySlug: "",
  customerName: "",
  customerPhone: "",
  expectedDate: "",
  invoiceId: 0,
  productId: 0,
  productName: "",
  productSlug: "",
  subcategoryId: 0,
  subcategoryName: "",
  subcategorySlug: "",
};

function resetFixture() {
  Object.assign(fixture, {
    branchAId: 0,
    branchAUserId: 0,
    branchBId: 0,
    branchBUserId: 0,
    branchProductId: 0,
    categoryId: 0,
    categoryName: "",
    categorySlug: "",
    customerName: "",
    customerPhone: "",
    expectedDate: "",
    invoiceId: 0,
    productId: 0,
    productName: "",
    productSlug: "",
    subcategoryId: 0,
    subcategoryName: "",
    subcategorySlug: "",
  });
}

function request(
  method: "GET" | "POST" | "DELETE",
  url: string,
  body?: unknown
): Cypress.Chainable<ApiResult> {
  return cy.window({ log: false }).then<ApiResult>((win) => {
    const options: RequestInit = {
      cache: "no-store",
      credentials: "include",
      method,
      redirect: "error",
    };
    if (body !== undefined) {
      options.body = JSON.stringify(body);
      options.headers = { "content-type": "application/json" };
    }

    return win
      .fetch(url, options)
      .then(async (response): Promise<ApiResult> => ({
        status: response.status,
        bodyText: await response.text(),
        contentType: response.headers.get("content-type") ?? "",
        transportError: null,
      }))
      .catch((error: unknown): ApiResult => ({
        status: null,
        bodyText: "",
        contentType: "",
        transportError: error instanceof Error ? error.message : String(error),
      }));
  });
}

function expectStatus<T>(result: ApiResult, expectedStatus: number, label: string): T {
  expect(result.transportError, `${label} transport`).to.equal(null);
  expect(result.status, label).to.equal(expectedStatus);
  return JSON.parse(result.bodyText) as T;
}

function readStatus<T>(
  method: "GET" | "POST" | "DELETE",
  url: string,
  body: unknown,
  status: number
): Cypress.Chainable<T> {
  return request(method, url, body).then((result) =>
    cy.wrap(expectStatus<T>(result, status, `${method} ${url}`), { log: false })
  );
}

function verifyLiveProfile(expectedUserId: number, expectedRole: RoleName) {
  return request("GET", "/api/auth/profile").then((result) => {
    const profile = expectStatus<AuthProfile>(result, 200, "authenticated profile");
    expect(profile.user).not.to.equal(null);
    expect(profile.user?.userId).to.equal(expectedUserId);
    expect(profile.user?.role).to.equal(expectedRole);
  });
}

function loginAs(role: RoleKey, expectedRole: RoleName, expectedUserId?: number) {
  let liveUserId = expectedUserId ?? 0;
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()))
    .then(() => cy.task<number>("admin:user-id", role, { log: false }))
    .then((seededUserId) => {
      liveUserId = seededUserId;
      if (expectedUserId !== undefined) expect(seededUserId).to.equal(expectedUserId);
      return cy.task<string>("admin:user-role", role, { log: false }).then((seededRole) => {
        expect(seededRole).to.equal(expectedRole);
        return cy.task<{ username: string; password: string }>("admin:credentials", role, {
          log: false,
        });
      });
    })
    .then(({ username, password }) =>
      request("POST", "/api/auth/login", { username, password }).then((result) => {
        const login = expectStatus<{ role: string }>(result, 200, `${role} login`);
        expect(login.role).to.equal(expectedRole);
        return verifyLiveProfile(liveUserId, expectedRole);
      })
    );
}

function loginAsSeededBranch(role: "branchA" | "branchB", identity: BranchIdentity) {
  return loginAs(role, "Branch", identity.userId);
}

function clearAuthentication() {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()))
    .then(() => cy.getCookies({ log: false }).should("have.length", 0));
}

function assertNoPrivateFields(bodyText: string, label: string) {
  expect(bodyText, `${label} buyer disclosure`).not.to.include(fixture.customerName);
  expect(bodyText, `${label} phone disclosure`).not.to.include(fixture.customerPhone);
}

function readDeniedRoutes(
  status: number,
  label: string,
  branchId: number,
  invoiceId: number
): Cypress.Chainable<null> {
  const routes = [
    `/api/admin/branches/${branchId}`,
    `/api/admin/branches/${branchId}/invoices`,
    `/api/admin/invoices/${invoiceId}`,
  ];

  const checkAt = (index: number): Cypress.Chainable<null> => {
    const url = routes[index];
    if (!url) return cy.wrap(null, { log: false });
    return request("GET", url).then((result) => {
      expectStatus<unknown>(result, status, `${label} GET ${url}`);
      if (label !== "anonymous") assertNoPrivateFields(result.bodyText, `${label} GET ${url}`);
      return checkAt(index + 1);
    });
  };

  return checkAt(0);
}

function exactInvoiceRows<T extends InvoiceHeader>(invoices: T[]): T[] {
  return invoices.filter(
    (invoice) =>
      invoice.Fullname === fixture.customerName && invoice.UserId === fixture.branchBUserId
  );
}

function assertInvoiceHeader(invoice: InvoiceHeader, invoiceId?: number) {
  expect(invoice).to.include({
    Fullname: fixture.customerName,
    Phonenumber: fixture.customerPhone,
    UserId: fixture.branchBUserId,
    TotalAmount: unitPrice * saleQuantity,
    Checked: true,
    Date: fixture.expectedDate,
  });
  expect(invoice.FactorGuid).to.match(/^FARABAK-[A-F0-9]+$/);
  if (invoiceId !== undefined) expect(invoice.Invoiceid).to.equal(invoiceId);
}

function assertBranchInvoiceList() {
  return readStatus<BranchInvoice[]>(
    "GET",
    `/api/admin/branches/${fixture.branchBId}/invoices`,
    undefined,
    200
  ).then((invoices) => {
    const exactRows = exactInvoiceRows(invoices);
    expect(exactRows, "exact Branch B buyer invoice rows").to.have.length(1);
    const invoice = exactRows[0];
    assertInvoiceHeader(invoice, fixture.invoiceId);
    expect(invoice.details).to.have.length(1);
    expect(invoice.details[0]).to.include({
      ProductId: fixture.productId,
      quantity: saleQuantity,
      Name: `شرح محصول ${fixture.productName}`,
      Type: fixture.productName,
    });
    expect(Number(invoice.details[0].price)).to.equal(unitPrice);
    expect(Number(invoice.details[0].total_price)).to.equal(unitPrice * saleQuantity);
    return invoice;
  });
}

function assertAdminInvoiceList() {
  return readStatus<AdminInvoice[]>("GET", "/api/admin/invoices", undefined, 200).then(
    (invoices) => {
      const exactRows = exactInvoiceRows(invoices);
      expect(exactRows, "exact Admin buyer invoice rows").to.have.length(1);
      const invoice = exactRows[0];
      assertInvoiceHeader(invoice, fixture.invoiceId);
      expect(invoice.Invoice_Details).to.have.length(1);
      expect(invoice.Invoice_Details[0]).to.include({
        ProductId: fixture.productId,
        quantity: saleQuantity,
      });
      expect(Number(invoice.Invoice_Details[0].price)).to.equal(unitPrice);
      expect(Number(invoice.Invoice_Details[0].total_price)).to.equal(unitPrice * saleQuantity);
      return invoice;
    }
  );
}

function assertInvoiceDetail(expectedHeader: InvoiceHeader) {
  return readStatus<AdminInvoice>(
    "GET",
    `/api/admin/invoices/${fixture.invoiceId}`,
    undefined,
    200
  ).then((invoice) => {
    assertInvoiceHeader(invoice, fixture.invoiceId);
    expect(invoice).to.include({
      FactorGuid: expectedHeader.FactorGuid,
      Fullname: expectedHeader.Fullname,
      Phonenumber: expectedHeader.Phonenumber,
      UserId: expectedHeader.UserId,
      TotalAmount: expectedHeader.TotalAmount,
      Checked: expectedHeader.Checked,
      Date: expectedHeader.Date,
    });
    expect(invoice.Invoice_Details).to.have.length(1);
    expect(invoice.Invoice_Details[0]).to.include({
      ProductId: fixture.productId,
      quantity: saleQuantity,
    });
    expect(Number(invoice.Invoice_Details[0].price)).to.equal(unitPrice);
    expect(Number(invoice.Invoice_Details[0].total_price)).to.equal(unitPrice * saleQuantity);
    return invoice;
  });
}

function assertBranchDetail(expectedBranch: BranchRecord) {
  return readStatus<BranchRecord>(
    "GET",
    `/api/admin/branches/${fixture.branchBId}`,
    undefined,
    200
  ).then((branch) => {
    expect(branch).to.deep.equal(expectedBranch);
    return branch;
  });
}

function assertExactStock() {
  return readStatus<BranchProduct[]>(
    "GET",
    `/api/admin/branches/${fixture.branchBId}/products`,
    undefined,
    200
  ).then((rows) => {
    const exactRows = rows.filter(
      (row) => row.branchid === fixture.branchBId && row.ProductId === fixture.productId
    );
    expect(exactRows, "exact Branch B stock row").to.have.length(1);
    expect(exactRows[0]).to.include({
      branchproductid: fixture.branchProductId,
      branchid: fixture.branchBId,
      ProductId: fixture.productId,
      quantity: expectedQuantity,
      Type: fixture.productName,
    });
  });
}

function recordCleanupFailure(failures: string[], label: string, reason: string) {
  failures.push(`${label}: ${reason}`);
}

function cleanupRead<T>(
  url: string,
  label: string,
  failures: string[]
): Cypress.Chainable<T | null> {
  return request("GET", url).then((result) => {
    if (result.transportError !== null) {
      recordCleanupFailure(failures, label, `transport error: ${result.transportError}`);
      return cy.wrap<T | null>(null, { log: false });
    }
    if (result.status !== 200) {
      recordCleanupFailure(failures, label, `expected HTTP 200, received ${result.status}`);
      return cy.wrap<T | null>(null, { log: false });
    }
    try {
      return cy.wrap<T | null>(JSON.parse(result.bodyText) as T, { log: false });
    } catch (error) {
      recordCleanupFailure(
        failures,
        label,
        `invalid JSON: ${error instanceof Error ? error.message : String(error)}`
      );
      return cy.wrap<T | null>(null, { log: false });
    }
  });
}

function cleanupMutation(
  method: "DELETE",
  url: string,
  body: unknown,
  label: string,
  failures: string[]
): Cypress.Chainable<null> {
  return request(method, url, body).then((result) => {
    if (result.transportError !== null) {
      recordCleanupFailure(failures, label, `transport error: ${result.transportError}`);
    } else if (result.status !== 200 && result.status !== 404) {
      recordCleanupFailure(failures, label, `expected HTTP 200 or 404, received ${result.status}`);
    }
    return cy.wrap(null, { log: false });
  });
}

function findCategoryIds(categories: CategoryIndexRow[], failures: string[]) {
  const categoryMatches = categories.filter(
    (category) => category.Slug === fixture.categorySlug && category.Name === fixture.categoryName
  );
  if (categoryMatches.length > 1) {
    recordCleanupFailure(failures, "category recovery", "unique category matched multiple rows");
  }
  const category = categoryMatches.length === 1 ? categoryMatches[0] : undefined;
  if (fixture.categoryId && category?.CategoryID !== fixture.categoryId) {
    recordCleanupFailure(failures, "category recovery", "captured ID did not match unique slug");
  }
  fixture.categoryId = category?.CategoryID ?? 0;

  const subcategoryMatches = categories.flatMap((candidate) =>
    candidate.Subcategories.filter(
      (subcategory) =>
        candidate.Slug === fixture.categorySlug &&
        candidate.Name === fixture.categoryName &&
        subcategory.Slug === fixture.subcategorySlug &&
        subcategory.Name === fixture.subcategoryName
    )
  );
  if (subcategoryMatches.length > 1) {
    recordCleanupFailure(
      failures,
      "subcategory recovery",
      "unique subcategory matched multiple rows"
    );
  }
  const subcategory = subcategoryMatches.length === 1 ? subcategoryMatches[0] : undefined;
  const subcategoryId = subcategory ? Number(subcategory.CategoryContentId) : 0;
  if (fixture.subcategoryId && subcategoryId !== fixture.subcategoryId) {
    recordCleanupFailure(
      failures,
      "subcategory recovery",
      "captured ID did not match unique parent and slug"
    );
  }
  fixture.subcategoryId = subcategoryId;
}

function recoverCategoryIds(failures: string[]): Cypress.Chainable<null> {
  if (!fixture.categorySlug && !fixture.subcategorySlug) return cy.wrap(null, { log: false });
  return cleanupRead<CategoryIndexRow[]>(
    "/api/categories/getAll",
    "category and subcategory recovery read",
    failures
  ).then<null>((categories) => {
    if (categories) findCategoryIds(categories, failures);
    return cy.wrap(null, { log: false });
  });
}

function recoverProductId(failures: string[]): Cypress.Chainable<null> {
  if (!fixture.productSlug) return cy.wrap(null, { log: false });
  return request("GET", `/api/products/getProductBySlug/${fixture.productSlug}`).then<null>(
    (result) => {
      if (result.transportError !== null) {
        recordCleanupFailure(
          failures,
          "product recovery",
          `transport error: ${result.transportError}`
        );
        return cy.wrap(null, { log: false });
      }
      if (result.status === 404) {
        if (fixture.productId) {
          recordCleanupFailure(failures, "product recovery", "captured ID has no exact slug match");
        }
        fixture.productId = 0;
        return cy.wrap(null, { log: false });
      }
      if (result.status !== 200) {
        recordCleanupFailure(
          failures,
          "product recovery",
          `expected HTTP 200 or 404, received ${result.status}`
        );
        return cy.wrap(null, { log: false });
      }
      const product = JSON.parse(result.bodyText) as ProductBySlug;
      if (product.productSlug !== fixture.productSlug || product.Type !== fixture.productName) {
        recordCleanupFailure(
          failures,
          "product recovery",
          "product did not match unique slug and name"
        );
        fixture.productId = 0;
        return cy.wrap(null, { log: false });
      }
      if (fixture.productId && fixture.productId !== product.ProductId) {
        recordCleanupFailure(failures, "product recovery", "captured ID did not match unique slug");
      }
      fixture.productId = product.ProductId;
      return cy.wrap(null, { log: false });
    }
  );
}

function cleanupInvoices(failures: string[]): Cypress.Chainable<boolean> {
  if (!fixture.customerName || !fixture.branchBUserId) return cy.wrap(true, { log: false });
  return cleanupRead<AdminInvoice[]>(
    "/api/admin/invoices",
    "invoice ownership recovery read",
    failures
  ).then<boolean>((invoices) => {
    if (!invoices) return cy.wrap(false, { log: false });
    const matchingInvoices = exactInvoiceRows(invoices);
    if (
      fixture.invoiceId &&
      !matchingInvoices.some((invoice) => invoice.Invoiceid === fixture.invoiceId)
    ) {
      recordCleanupFailure(
        failures,
        "invoice ownership check",
        "captured Invoiceid was not present under the exact buyer and Branch B user"
      );
    }

    const deleteMatchingInvoice = (index: number): Cypress.Chainable<null> => {
      const invoice = matchingInvoices[index];
      if (!invoice) return cy.wrap(null, { log: false });
      return cleanupMutation(
        "DELETE",
        `/api/admin/invoices?invoiceId=${invoice.Invoiceid}`,
        undefined,
        `invoice ${invoice.Invoiceid} cleanup`,
        failures
      ).then(() => deleteMatchingInvoice(index + 1));
    };

    return deleteMatchingInvoice(0).then(() =>
      cleanupRead<AdminInvoice[]>("/api/admin/invoices", "invoice absence read", failures).then(
        (remaining) => {
          if (!remaining) return cy.wrap(false, { log: false });
          const survivors = exactInvoiceRows(remaining);
          if (survivors.length > 0) {
            recordCleanupFailure(
              failures,
              "invoice absence check",
              `${survivors.length} exact buyer and Branch B user invoice(s) remain`
            );
            return cy.wrap(false, { log: false });
          }
          return cy.wrap(true, { log: false });
        }
      )
    );
  });
}

function cleanupBranchStock(failures: string[]): Cypress.Chainable<boolean> {
  if (!fixture.branchBId || (!fixture.productId && !fixture.productName)) {
    return cy.wrap(true, { log: false });
  }
  return recoverProductId(failures).then<boolean>(() => {
    if (!fixture.productId) return cy.wrap(true, { log: false });
    return cleanupRead<BranchProduct[]>(
      `/api/admin/branches/${fixture.branchBId}/products`,
      "Branch B stock recovery read",
      failures
    ).then<boolean>((rows) => {
      if (!rows) return cy.wrap(false, { log: false });
      const matches = rows.filter(
        (row) => row.branchid === fixture.branchBId && row.ProductId === fixture.productId
      );
      if (matches.length > 1) {
        recordCleanupFailure(
          failures,
          "Branch B stock ownership",
          "product matched multiple stock rows"
        );
        return cy.wrap(false, { log: false });
      }
      if (matches.length === 0) return cy.wrap(true, { log: false });
      const stock = matches[0];
      if (stock.Type !== fixture.productName) {
        recordCleanupFailure(
          failures,
          "Branch B stock ownership",
          "stock product name did not match fixture"
        );
        return cy.wrap(false, { log: false });
      }
      if (fixture.branchProductId && stock.branchproductid !== fixture.branchProductId) {
        recordCleanupFailure(
          failures,
          "Branch B stock ownership",
          "captured row ID did not match branch/product identity"
        );
      }
      fixture.branchProductId = stock.branchproductid;
      return cleanupMutation(
        "DELETE",
        `/api/admin/branches/${fixture.branchBId}/products/${fixture.productId}`,
        undefined,
        "Branch B stock cleanup",
        failures
      ).then(() =>
        cleanupRead<BranchProduct[]>(
          `/api/admin/branches/${fixture.branchBId}/products`,
          "Branch B stock absence read",
          failures
        ).then<boolean>((remainingRows) => {
          if (!remainingRows) return cy.wrap(false, { log: false });
          const remains = remainingRows.some(
            (row) =>
              row.branchid === fixture.branchBId &&
              row.ProductId === fixture.productId &&
              row.branchproductid === fixture.branchProductId &&
              row.Type === fixture.productName
          );
          if (remains)
            recordCleanupFailure(
              failures,
              "Branch B stock absence check",
              "test stock row remains"
            );
          return cy.wrap(!remains, { log: false });
        })
      );
    });
  });
}

function cleanupProduct(failures: string[]): Cypress.Chainable<boolean> {
  if (!fixture.productSlug) return cy.wrap(true, { log: false });
  return recoverProductId(failures).then<boolean>(() => {
    if (!fixture.productId) return cy.wrap(true, { log: false });
    return cleanupMutation(
      "DELETE",
      `/api/admin/products/${fixture.productId}`,
      undefined,
      "product cleanup",
      failures
    ).then(() =>
      request("GET", `/api/products/getProductBySlug/${fixture.productSlug}`).then<boolean>(
        (result) => {
          if (result.transportError !== null) {
            recordCleanupFailure(
              failures,
              "product absence check",
              `transport error: ${result.transportError}`
            );
            return cy.wrap(false, { log: false });
          }
          if (result.status !== 404) {
            recordCleanupFailure(
              failures,
              "product absence check",
              `expected HTTP 404, received ${result.status}`
            );
            return cy.wrap(false, { log: false });
          }
          fixture.productId = 0;
          return cy.wrap(true, { log: false });
        }
      )
    );
  });
}

function cleanupCategories(failures: string[]): Cypress.Chainable<null> {
  return recoverCategoryIds(failures)
    .then<null>(() => {
      const deleteSubcategory = fixture.subcategoryId
        ? cleanupMutation(
            "DELETE",
            "/api/categories/delete",
            { subCategoryId: fixture.subcategoryId },
            "subcategory cleanup",
            failures
          )
        : cy.wrap(null, { log: false });
      return deleteSubcategory.then(() => {
        fixture.subcategoryId = 0;
        return recoverCategoryIds(failures).then<null>(() => {
          if (!fixture.categoryId) return cy.wrap(null, { log: false });
          return cleanupMutation(
            "DELETE",
            "/api/categories/delete",
            { categoryId: fixture.categoryId },
            "category cleanup",
            failures
          );
        });
      });
    })
    .then<null>(() =>
      cleanupRead<CategoryIndexRow[]>(
        "/api/categories/getAll",
        "category absence read",
        failures
      ).then<null>((categories) => {
        if (!categories) return cy.wrap(null, { log: false });
        const categoryRemains = categories.some(
          (category) =>
            category.Slug === fixture.categorySlug && category.Name === fixture.categoryName
        );
        const subcategoryRemains = categories.some(
          (category) =>
            category.Slug === fixture.categorySlug &&
            category.Subcategories.some(
              (subcategory) =>
                subcategory.Slug === fixture.subcategorySlug &&
                subcategory.Name === fixture.subcategoryName
            )
        );
        if (categoryRemains || subcategoryRemains) {
          recordCleanupFailure(
            failures,
            "category absence check",
            "test category hierarchy remains"
          );
        }
        return cy.wrap(null, { log: false });
      })
    );
}

describe("Branch and invoice detail read authorization over same-origin HTTP", () => {
  beforeEach(() => {
    resetFixture();
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (!fixture.categorySlug && !fixture.productSlug && !fixture.customerName) return;
    const failures: string[] = [];
    return loginAs("admin", "Admin")
      .then(() => cleanupInvoices(failures))
      .then((invoicesAbsent) =>
        cleanupBranchStock(failures).then((stockAbsent) => ({ invoicesAbsent, stockAbsent }))
      )
      .then(
        ({
          invoicesAbsent,
          stockAbsent,
        }): Cypress.Chainable<{
          productAbsent: boolean;
          stockAbsent: boolean;
        }> => {
          if (!invoicesAbsent || !stockAbsent) {
            return cy.wrap<{ productAbsent: boolean; stockAbsent: boolean }>(
              { productAbsent: false, stockAbsent },
              { log: false }
            );
          }
          return cleanupProduct(failures).then((productAbsent) =>
            cy.wrap<{ productAbsent: boolean; stockAbsent: boolean }>(
              { productAbsent, stockAbsent },
              { log: false }
            )
          );
        }
      )
      .then<null>((cleanupState) => {
        if (!cleanupState.stockAbsent || !cleanupState.productAbsent) {
          return cy.wrap(null, { log: false });
        }
        return cleanupCategories(failures);
      })
      .then<null>(() => {
        expect(failures, "exact fixture cleanup").to.deep.equal([]);
        return cy.wrap(null, { log: false });
      });
  });

  it("denies foreign reads and permits Branch B owner and Admin reads of the exact invoice", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    fixture.categorySlug = `e2ebrread${suffix}`;
    fixture.categoryName = `دسته خواندن شعبه ${suffix}`;
    fixture.subcategorySlug = `e2ebrreadsub${suffix}`;
    fixture.subcategoryName = `زیردسته خواندن شعبه ${suffix}`;
    fixture.productSlug = `e2ebrreadproduct${suffix}`;
    fixture.productName = `محصول خواندن شعبه ${suffix}`;
    fixture.customerName = `QA branch read buyer ${suffix}`;
    fixture.customerPhone = `09${suffix.slice(0, 9)}`;
    fixture.expectedDate = new Date().toISOString().slice(0, 10);
    let branchIdentities: BranchIdentityPair = {
      branchA: { userId: 0, branchId: 0 },
      branchB: { userId: 0, branchId: 0 },
    };

    cy.visit("/");
    loginAs("admin", "Admin");
    cy.task<BranchIdentityPair>("admin:warranty-create-branch-db-identities", null, {
      log: false,
    })
      .then((identities) => {
        // The runner verifies both seeded branch/user relationships against the guarded DB.
        branchIdentities = identities;
        fixture.branchAId = identities.branchA.branchId;
        fixture.branchAUserId = identities.branchA.userId;
        fixture.branchBId = identities.branchB.branchId;
        fixture.branchBUserId = identities.branchB.userId;
        expect(fixture.branchAId).not.to.equal(fixture.branchBId);
        return request("GET", `/api/admin/branches/${fixture.branchBId}`).then((result) => {
          const branch = expectStatus<BranchRecord>(result, 200, "Admin Branch B baseline");
          expect(branch.branchid).to.equal(fixture.branchBId);
          return branch;
        });
      })
      .then((branchB) => {
        return request("POST", "/api/categories/createCategory", {
          type: "Category",
          data: {
            name: fixture.categoryName,
            slug: fixture.categorySlug,
            available: true,
            seoTitle: fixture.categoryName,
            seoDescription: fixture.categoryName,
            seoKeywords: [suffix],
          },
        })
          .then((result) => {
            const created = expectStatus<{ category: { CategoryID: number } }>(
              result,
              201,
              "test category create"
            );
            fixture.categoryId = created.category.CategoryID;
            expect(fixture.categoryId).to.be.greaterThan(0);
            return request("POST", "/api/categories/createSubcategory", {
              type: "Subcategory",
              data: {
                name: fixture.subcategoryName,
                slug: fixture.subcategorySlug,
                available: true,
                parentCategoryId: fixture.categoryId,
                seoTitle: fixture.subcategoryName,
                seoDescription: fixture.subcategoryName,
                seoKeywords: [suffix],
              },
            });
          })
          .then((result) => {
            const created = expectStatus<{ subcategory: { CategoryContentId: number } }>(
              result,
              200,
              "test subcategory create"
            );
            fixture.subcategoryId = Number(created.subcategory.CategoryContentId);
            expect(fixture.subcategoryId).to.be.greaterThan(0);
            return request("POST", "/api/admin/products/createNewProduct", {
              Type: fixture.productName,
              Slug: fixture.productSlug,
              Description: `branch-read-${suffix}`,
              CategoryId: fixture.categoryId,
              CategoryContentId: String(fixture.subcategoryId),
              Available: true,
              Price: String(unitPrice),
              Discount: "0",
              Name: `شرح محصول ${fixture.productName}`,
              SEO_Title: fixture.productName,
              SEO_Description: fixture.productName,
            });
          })
          .then((result) => {
            const created = expectStatus<{ ProductId: number }>(result, 201, "test product create");
            fixture.productId = created.ProductId;
            expect(fixture.productId).to.be.greaterThan(0);
            return request("POST", `/api/admin/branches/${fixture.branchBId}/products`, {
              productId: fixture.productId,
              quantity: startingQuantity,
            });
          })
          .then((result) => {
            const stock = expectStatus<BranchProduct>(result, 201, "Branch B stock assignment");
            fixture.branchProductId = stock.branchproductid;
            expect(stock).to.include({
              branchid: fixture.branchBId,
              ProductId: fixture.productId,
              quantity: startingQuantity,
            });
            return loginAsSeededBranch("branchB", branchIdentities.branchB);
          })
          .then(() =>
            request("POST", "/api/admin/invoices", {
              branchId: fixture.branchBId,
              invoiceData: {
                Fullname: fixture.customerName,
                Phonenumber: fixture.customerPhone,
                TotalAmount: unitPrice * saleQuantity,
                Date: fixture.expectedDate,
                UserId: fixture.branchBUserId,
                products: [
                  {
                    ProductId: fixture.productId,
                    quantity: saleQuantity,
                    price: unitPrice,
                    total_price: unitPrice * saleQuantity,
                  },
                ],
              },
            })
          )
          .then((result) => {
            const created = expectStatus<{ invoice: { Invoiceid: number } }>(
              result,
              201,
              "Branch B test invoice create"
            );
            expect(created.invoice.Invoiceid).to.be.greaterThan(0);
            return loginAs("admin", "Admin");
          })
          .then(() =>
            request("GET", "/api/admin/invoices").then((result) => {
              const invoices = expectStatus<AdminInvoice[]>(
                result,
                200,
                "Admin invoice fixture recovery"
              );
              const matching = exactInvoiceRows(invoices);
              expect(
                matching,
                "invoice recovered by unique buyer and Branch B user"
              ).to.have.length(1);
              fixture.invoiceId = matching[0].Invoiceid;
              assertInvoiceHeader(matching[0]);
              expect(matching[0].Invoice_Details).to.have.length(1);
              expect(matching[0].Invoice_Details[0]).to.include({
                ProductId: fixture.productId,
                quantity: saleQuantity,
              });
              expect(Number(matching[0].Invoice_Details[0].price)).to.equal(unitPrice);
              expect(Number(matching[0].Invoice_Details[0].total_price)).to.equal(
                unitPrice * saleQuantity
              );
              return assertExactStock();
            })
          )
          .then(() => clearAuthentication())
          .then(() => readDeniedRoutes(401, "anonymous", fixture.branchBId, fixture.invoiceId))
          .then(() => loginAs("public", "Public"))
          .then(() => readDeniedRoutes(403, "Public", fixture.branchBId, fixture.invoiceId))
          .then(() => loginAsSeededBranch("branchA", branchIdentities.branchA))
          .then(() => readDeniedRoutes(403, "Branch A", fixture.branchBId, fixture.invoiceId))
          .then(() => loginAsSeededBranch("branchB", branchIdentities.branchB))
          .then(() => assertBranchDetail(branchB))
          .then(() => assertBranchInvoiceList())
          .then((invoice) => assertInvoiceDetail(invoice))
          .then(() => loginAs("admin", "Admin"))
          .then(() => assertBranchDetail(branchB))
          .then(() => assertAdminInvoiceList())
          .then((invoice) => assertInvoiceDetail(invoice))
          .then(() => assertExactStock());
      });
  });
});
