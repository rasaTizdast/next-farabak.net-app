export {};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number } };
type ProductCreated = { ProductId: number };
type BranchProductRow = {
  branchproductid: number;
  branchid: number;
  ProductId: number;
  quantity: number;
  Type?: string;
};
type CategoryIndexRow = {
  CategoryID: number;
  Name: string;
  Slug: string;
  Subcategories: {
    CategoryContentId: number | string;
    CategoryID: number;
    Name: string;
    Slug: string;
  }[];
};
type ProductBySlug = { ProductId: number; productSlug: string; Type: string };
type CleanupFetchResult = {
  status: number | null;
  bodyText: string;
  transportError: string | null;
};
type AdminInvoice = {
  Invoiceid: number;
  Fullname: string;
  UserId: number;
};
type InvoiceCreated = { invoice?: { Invoiceid?: number } };
type AuthProfile = { user: { userId: number; role: string } | null };
type OwnedFixture = {
  categoryId: number;
  subcategoryId: number;
  productId: number;
  branchAId: number;
  branchAUserId: number;
  branchBId: number;
  branchProductId: number;
  invoiceId: number;
  customerName: string;
  categorySlug: string;
  categoryName: string;
  subcategorySlug: string;
  subcategoryName: string;
  productSlug: string;
  productType: string;
};

const branchBQuantity = 13;

let owned: OwnedFixture;

function emptyFixture(): OwnedFixture {
  return {
    categoryId: 0,
    subcategoryId: 0,
    productId: 0,
    branchAId: 0,
    branchAUserId: 0,
    branchBId: 0,
    branchProductId: 0,
    invoiceId: 0,
    customerName: "",
    categorySlug: "",
    categoryName: "",
    subcategorySlug: "",
    subcategoryName: "",
    productSlug: "",
    productType: "",
  };
}

function loginAs(role: "admin" | "branchA", expectedUserId?: number) {
  const expectedRole = role === "admin" ? "Admin" : "Branch";

  return cy
    .visit("/")
    .then(() => cy.clearCookies({ log: false }))
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() =>
      cy.task<{ username: string; password: string }>("admin:credentials", role, { log: false })
    )
    .then(({ username, password }) =>
      cy
        .request({
          method: "POST",
          url: "/api/auth/login",
          body: { username, password },
          retryOnNetworkFailure: false,
          log: false,
        })
        .its("status")
        .should("eq", 200)
    )
    .then(() =>
      cy.request<AuthProfile>({
        url: "/api/auth/profile",
        log: false,
      })
    )
    .then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.user).not.to.equal(null);
      expect(body.user?.role).to.equal(expectedRole);
      if (expectedUserId !== undefined) expect(body.user?.userId).to.equal(expectedUserId);
    });
}

function recordFailure(failures: string[], label: string, reason: string) {
  failures.push(`${label}: ${reason}`);
}

function cleanupFetch(
  method: "DELETE" | "GET" | "POST",
  url: string,
  body?: unknown
): Cypress.Chainable<CleanupFetchResult> {
  const options: RequestInit = { credentials: "include", method };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
    options.headers = { "content-type": "application/json" };
  }

  return cy.window({ log: false }).then<CleanupFetchResult>((win) =>
    win
      .fetch(url, options)
      .then(async (response) => ({
        status: response.status,
        bodyText: await response.text(),
        transportError: null,
      }))
      .catch((error: unknown): CleanupFetchResult => ({
        status: null,
        bodyText: "",
        transportError: error instanceof Error ? error.message : String(error),
      }))
  );
}

function cleanupRead<T>(
  url: string,
  label: string,
  failures: string[]
): Cypress.Chainable<T | null> {
  return cleanupFetch("GET", url).then((result) => {
    if (result.transportError !== null) {
      recordFailure(failures, label, `transport error: ${result.transportError}`);
      return cy.wrap<T | null>(null, { log: false });
    }
    if (result.status !== 200) {
      recordFailure(failures, label, `expected HTTP 200, received ${result.status}`);
      return cy.wrap<T | null>(null, { log: false });
    }
    return cy.wrap<T | null>(JSON.parse(result.bodyText) as T, { log: false });
  });
}

function cleanupStatus(
  result: CleanupFetchResult,
  label: string,
  expectedStatuses: number[],
  failures: string[]
) {
  if (result.transportError !== null) {
    recordFailure(failures, label, `transport error: ${result.transportError}`);
    return false;
  }
  if (result.status === null || !expectedStatuses.includes(result.status)) {
    recordFailure(failures, label, `unexpected HTTP ${result.status}`);
    return false;
  }
  return true;
}

function categoryIndex(failures: string[], label: string) {
  return cleanupRead<CategoryIndexRow[]>("/api/categories/getAll", label, failures);
}

function recoverCategoryIds(failures: string[]) {
  if (!owned.categorySlug && !owned.subcategorySlug) return cy.wrap(null, { log: false });

  return categoryIndex(failures, "category fixture recovery").then((categories) => {
    if (!categories) {
      owned.categoryId = 0;
      owned.subcategoryId = 0;
      return null;
    }

    const categoryMatches = categories.filter(
      (category) => category.Slug === owned.categorySlug && category.Name === owned.categoryName
    );
    if (categoryMatches.length > 1) {
      recordFailure(failures, "category fixture recovery", "unique category matched multiple rows");
      owned.categoryId = 0;
      owned.subcategoryId = 0;
    } else if (categoryMatches.length === 1) {
      const categoryId = categoryMatches[0].CategoryID;
      if (owned.categoryId && owned.categoryId !== categoryId) {
        recordFailure(failures, "category fixture recovery", "category ID did not match its slug");
      }
      owned.categoryId = categoryId;
    } else {
      owned.categoryId = 0;
      owned.subcategoryId = 0;
    }

    const subcategoryMatches = categories.flatMap((category) =>
      category.Subcategories.filter(
        (subcategory) =>
          subcategory.Slug === owned.subcategorySlug &&
          subcategory.Name === owned.subcategoryName &&
          category.Slug === owned.categorySlug &&
          category.Name === owned.categoryName
      ).map((subcategory) => ({ categoryId: category.CategoryID, subcategory }))
    );
    if (subcategoryMatches.length > 1) {
      recordFailure(
        failures,
        "subcategory fixture recovery",
        "unique subcategory matched multiple rows"
      );
      owned.subcategoryId = 0;
    } else if (subcategoryMatches.length === 1) {
      const { categoryId, subcategory } = subcategoryMatches[0];
      const subcategoryId = Number(subcategory.CategoryContentId);
      if (!Number.isSafeInteger(subcategoryId) || subcategoryId < 1) {
        recordFailure(failures, "subcategory fixture recovery", "invalid CategoryContentId");
        owned.subcategoryId = 0;
      } else {
        if (owned.categoryId && owned.categoryId !== categoryId) {
          recordFailure(
            failures,
            "subcategory fixture recovery",
            "parent category ID did not match its unique slug"
          );
        }
        if (owned.subcategoryId && owned.subcategoryId !== subcategoryId) {
          recordFailure(
            failures,
            "subcategory fixture recovery",
            "subcategory ID did not match its unique slug"
          );
        }
        owned.categoryId = categoryId;
        owned.subcategoryId = subcategoryId;
      }
    } else {
      owned.subcategoryId = 0;
    }
    return null;
  });
}

function recoverProductId(failures: string[]) {
  if (!owned.productSlug) return cy.wrap(null, { log: false });

  return cleanupFetch("GET", `/api/products/getProductBySlug/${owned.productSlug}`).then(
    (result) => {
      if (result.transportError !== null) {
        recordFailure(
          failures,
          "product fixture recovery",
          `transport error: ${result.transportError}`
        );
        owned.productId = 0;
        return null;
      }
      if (result.status === 404) {
        owned.productId = 0;
        return null;
      }
      if (result.status !== 200) {
        recordFailure(
          failures,
          "product fixture recovery",
          `expected HTTP 200 or 404, received ${result.status}`
        );
        owned.productId = 0;
        return null;
      }
      const body = JSON.parse(result.bodyText) as ProductBySlug;
      if (body.productSlug !== owned.productSlug || body.Type !== owned.productType) {
        recordFailure(
          failures,
          "product fixture recovery",
          "product did not match its unique slug and type"
        );
        owned.productId = 0;
        return null;
      }
      if (owned.productId && owned.productId !== body.ProductId) {
        recordFailure(
          failures,
          "product fixture recovery",
          "product ID did not match its unique slug"
        );
      }
      owned.productId = body.ProductId;
      return null;
    }
  );
}

function recoverBranchProductId(failures: string[]) {
  if (!owned.branchBId || (!owned.productId && !owned.productType)) {
    return cy.wrap(null, { log: false });
  }

  return cleanupRead<BranchProductRow[]>(
    `/api/admin/branches/${owned.branchBId}/products`,
    "Branch B stock fixture recovery",
    failures
  ).then((rows) => {
    if (!rows) return null;
    const fixtureRows = rows.filter(
      (row) =>
        row.branchid === owned.branchBId &&
        (owned.productId ? row.ProductId === owned.productId : row.Type === owned.productType) &&
        row.Type === owned.productType
    );
    if (fixtureRows.length > 1) {
      recordFailure(
        failures,
        "Branch B stock fixture recovery",
        "unique product matched multiple rows"
      );
      owned.branchProductId = 0;
      return null;
    }
    if (fixtureRows.length === 0) owned.branchProductId = 0;
    if (fixtureRows.length === 1) {
      const row = fixtureRows[0];
      if (owned.productId && owned.productId !== row.ProductId) {
        recordFailure(
          failures,
          "Branch B stock fixture recovery",
          "stock ProductId did not match the product slug"
        );
        return null;
      }
      if (owned.branchProductId && owned.branchProductId !== row.branchproductid) {
        recordFailure(
          failures,
          "Branch B stock fixture recovery",
          "stock row ID did not match the unique product"
        );
      }
      owned.productId = row.ProductId;
      owned.branchProductId = row.branchproductid;
    }
    return null;
  });
}

function matchingInvoiceIds(invoices: AdminInvoice[]) {
  return invoices
    .filter(
      (invoice) => invoice.Fullname === owned.customerName && invoice.UserId === owned.branchAUserId
    )
    .map((invoice) => invoice.Invoiceid);
}

function deleteOwnedInvoiceIds(invoiceIds: number[], failures: string[]): Cypress.Chainable<null> {
  if (invoiceIds.length === 0) return cy.wrap(null, { log: false });

  const [invoiceId, ...remainingIds] = invoiceIds;
  return cleanupFetch("DELETE", `/api/admin/invoices?invoiceId=${invoiceId}`).then((result) => {
    cleanupStatus(result, `invoice ${invoiceId} cleanup`, [200, 404], failures);
    return deleteOwnedInvoiceIds(remainingIds, failures);
  });
}

function verifyOwnedInvoicesAbsent(failures: string[]) {
  return cleanupRead<AdminInvoice[]>(
    "/api/admin/invoices",
    "invoice fixture absence check",
    failures
  ).then((remainingInvoices) => {
    if (remainingInvoices && matchingInvoiceIds(remainingInvoices).length > 0) {
      recordFailure(failures, "invoice fixture absence check", "test buyer invoice remains");
    }
    return null;
  });
}

function cleanupInvoiceList(invoices: AdminInvoice[], failures: string[]) {
  const capturedInvoice = owned.invoiceId
    ? invoices.find((invoice) => invoice.Invoiceid === owned.invoiceId)
    : undefined;
  if (
    capturedInvoice &&
    (capturedInvoice.Fullname !== owned.customerName ||
      capturedInvoice.UserId !== owned.branchAUserId)
  ) {
    recordFailure(
      failures,
      "invoice fixture ownership check",
      "captured Invoiceid belongs to a different buyer or user; it was not deleted"
    );
  }

  const invoiceIds = matchingInvoiceIds(invoices);
  return deleteOwnedInvoiceIds(invoiceIds, failures).then(() =>
    verifyOwnedInvoicesAbsent(failures)
  );
}

function cleanupOwnedInvoices(failures: string[]) {
  if (!owned.customerName || !owned.branchAUserId) return cy.wrap(null, { log: false });

  return cleanupRead<AdminInvoice[]>(
    "/api/admin/invoices",
    "invoice fixture ownership check",
    failures
  ).then((invoices) => {
    if (invoices) return cleanupInvoiceList(invoices, failures);
    return cleanupRead<AdminInvoice[]>(
      "/api/admin/invoices",
      "invoice fixture recovery reread",
      failures
    ).then((recoveredInvoices) => {
      if (recoveredInvoices) return cleanupInvoiceList(recoveredInvoices, failures);
      return verifyOwnedInvoicesAbsent(failures);
    });
  });
}

function cleanupOwnedStock(failures: string[]) {
  if (!owned.branchBId || (!owned.productId && !owned.productType)) {
    return cy.wrap(null, { log: false });
  }

  const branchProductsUrl = `/api/admin/branches/${owned.branchBId}/products`;
  return cleanupRead<BranchProductRow[]>(
    branchProductsUrl,
    "Branch B stock cleanup read",
    failures
  ).then((rows) => {
    if (!rows) return null;
    const fixtureRows = rows.filter(
      (row) =>
        row.branchid === owned.branchBId &&
        (owned.productId ? row.ProductId === owned.productId : row.Type === owned.productType) &&
        row.Type === owned.productType
    );
    if (fixtureRows.length > 1) {
      recordFailure(
        failures,
        "Branch B stock cleanup",
        "unique product matched multiple rows; rows were preserved"
      );
      return null;
    }
    if (fixtureRows.length === 0) return null;

    const fixtureRow = fixtureRows[0];
    if (
      (owned.productId && fixtureRow.ProductId !== owned.productId) ||
      (owned.branchProductId && fixtureRow.branchproductid !== owned.branchProductId)
    ) {
      recordFailure(
        failures,
        "Branch B stock cleanup",
        "captured row IDs did not match the exact product and branch row"
      );
    }
    owned.productId = fixtureRow.ProductId;
    owned.branchProductId = fixtureRow.branchproductid;

    return cleanupFetch(
      "DELETE",
      `/api/admin/branches/${owned.branchBId}/products/${owned.productId}`
    )
      .then((result) => {
        cleanupStatus(result, "Branch B stock cleanup", [200, 404], failures);
        return cleanupRead<BranchProductRow[]>(
          branchProductsUrl,
          "Branch B stock absence check",
          failures
        );
      })
      .then((remainingRows) => {
        if (!remainingRows) return null;
        const fixtureRemains = remainingRows.some(
          (row) =>
            row.branchid === owned.branchBId &&
            row.ProductId === owned.productId &&
            row.branchproductid === owned.branchProductId &&
            row.Type === owned.productType
        );
        if (fixtureRemains) {
          recordFailure(failures, "Branch B stock absence check", "test-owned stock row remains");
        }
        return null;
      });
  });
}

function cleanupOwnedProduct(failures: string[]) {
  if (!owned.productSlug) return cy.wrap(null, { log: false });
  const productBySlugUrl = `/api/products/getProductBySlug/${owned.productSlug}`;

  return cleanupFetch("GET", productBySlugUrl).then((result) => {
    if (result.transportError !== null) {
      recordFailure(failures, "product cleanup read", `transport error: ${result.transportError}`);
      return null;
    }
    if (result.status === 404) return null;
    if (result.status !== 200) {
      recordFailure(
        failures,
        "product cleanup read",
        `expected HTTP 200 or 404, received ${result.status}`
      );
      return null;
    }
    const body = JSON.parse(result.bodyText) as ProductBySlug;
    if (body.productSlug !== owned.productSlug || body.Type !== owned.productType) {
      recordFailure(
        failures,
        "product cleanup read",
        "product did not match its unique slug and type; it was preserved"
      );
      return null;
    }
    if (owned.productId && owned.productId !== body.ProductId) {
      recordFailure(
        failures,
        "product cleanup read",
        "captured product ID did not match its unique slug"
      );
    }
    owned.productId = body.ProductId;
    return cleanupFetch("DELETE", `/api/admin/products/${owned.productId}`).then((deleteResult) => {
      cleanupStatus(deleteResult, "product cleanup", [200, 404], failures);
      return cleanupFetch("GET", productBySlugUrl).then((verifyResult) => {
        if (verifyResult.transportError !== null) {
          recordFailure(
            failures,
            "product absence check",
            `transport error: ${verifyResult.transportError}`
          );
        } else if (verifyResult.status !== 404) {
          recordFailure(
            failures,
            "product absence check",
            `expected HTTP 404, received ${verifyResult.status}`
          );
        }
        return null;
      });
    });
  });
}

function cleanupOwnedSubcategory(failures: string[]) {
  return recoverCategoryIds(failures).then(() => {
    if (!owned.subcategoryId) return null;

    return cleanupFetch("DELETE", "/api/categories/delete", {
      subCategoryId: owned.subcategoryId,
    }).then((result) => {
      cleanupStatus(result, "subcategory cleanup", [200, 404], failures);
      return null;
    });
  });
}

function cleanupOwnedCategory(failures: string[]) {
  return recoverCategoryIds(failures).then(() => {
    if (!owned.categoryId) return null;

    return cleanupFetch("DELETE", "/api/categories/delete", {
      categoryId: owned.categoryId,
    }).then((result) => {
      cleanupStatus(result, "category cleanup", [200, 404], failures);
      return null;
    });
  });
}

function verifyCategoryFixtureAbsent(failures: string[]) {
  if (!owned.categorySlug && !owned.subcategorySlug) return cy.wrap(null, { log: false });

  return categoryIndex(failures, "category fixture absence check").then((categories) => {
    if (!categories) return null;
    const categoryRemains = categories.some(
      (category) =>
        category.Slug === owned.categorySlug &&
        category.Name === owned.categoryName &&
        (!owned.categoryId || category.CategoryID === owned.categoryId)
    );
    const subcategoryRemains = categories.some(
      (category) =>
        category.Slug === owned.categorySlug &&
        category.Name === owned.categoryName &&
        category.Subcategories.some(
          (subcategory) =>
            subcategory.Slug === owned.subcategorySlug &&
            subcategory.Name === owned.subcategoryName &&
            (!owned.subcategoryId || Number(subcategory.CategoryContentId) === owned.subcategoryId)
        )
    );
    if (categoryRemains || subcategoryRemains) {
      recordFailure(
        failures,
        "category fixture absence check",
        "test-owned category or subcategory remains"
      );
    }
    return null;
  });
}

function loginAsAdminForCleanup(failures: string[]) {
  return cy
    .task<{ username: string; password: string }>("admin:credentials", "admin", { log: false })
    .then(({ username, password }) =>
      cleanupFetch("POST", "/api/auth/login", { username, password })
    )
    .then((loginResult) => {
      cleanupStatus(loginResult, "Admin cleanup login", [200], failures);
      return cleanupFetch("GET", "/api/auth/profile");
    })
    .then((profileResult) => {
      if (profileResult.transportError !== null) {
        recordFailure(
          failures,
          "Admin cleanup profile",
          `transport error: ${profileResult.transportError}`
        );
      } else if (profileResult.status !== 200) {
        recordFailure(
          failures,
          "Admin cleanup profile",
          `expected HTTP 200, received ${profileResult.status}`
        );
      } else {
        const profile = JSON.parse(profileResult.bodyText) as AuthProfile;
        if (profile.user?.role !== "Admin") {
          recordFailure(failures, "Admin cleanup profile", "authenticated user is not Admin");
        }
      }
      return null;
    });
}

describe("branch invoice ownership over HTTP", () => {
  beforeEach(() => {
    owned = emptyFixture();

    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (
      !owned.categorySlug &&
      !owned.subcategorySlug &&
      !owned.productSlug &&
      !owned.customerName
    ) {
      return;
    }

    const cleanupFailures: string[] = [];

    return loginAsAdminForCleanup(cleanupFailures)
      .then(() => recoverCategoryIds(cleanupFailures))
      .then(() => recoverProductId(cleanupFailures))
      .then(() => recoverBranchProductId(cleanupFailures))
      .then(() => cleanupOwnedInvoices(cleanupFailures))
      .then(() => cleanupOwnedStock(cleanupFailures))
      .then(() => cleanupOwnedProduct(cleanupFailures))
      .then(() => cleanupOwnedSubcategory(cleanupFailures))
      .then(() => cleanupOwnedCategory(cleanupFailures))
      .then(() => verifyCategoryFixtureAbsent(cleanupFailures))
      .then(() => {
        expect(cleanupFailures, "owned fixture cleanup failures").to.deep.equal([]);
      });
  });

  it("rejects Branch A invoice creation against Branch B stock", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const categorySlug = `e2ebrinv${suffix}`;
    const subcategorySlug = `e2ebrinvsub${suffix}`;
    const productSlug = `e2ebrinvproduct${suffix}`;
    const categoryName = `دسته فاکتور شعبه آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته فاکتور شعبه آزمایشی ${suffix}`;
    const productName = `محصول فاکتور شعبه آزمایشی ${suffix}`;
    const customerName = `QA foreign branch buyer ${suffix}`;
    const unitPrice = 123456;

    owned.customerName = customerName;
    owned.categorySlug = categorySlug;
    owned.categoryName = categoryName;
    owned.subcategorySlug = subcategorySlug;
    owned.subcategoryName = subcategoryName;
    owned.productSlug = productSlug;
    owned.productType = productName;

    loginAs("admin")
      .then(() => cy.task<number>("admin:branch-id", "branchA", { log: false }))
      .then((branchAId) => {
        owned.branchAId = branchAId;
        return cy.task<number>("admin:branch-id", "branchB", { log: false });
      })
      .then((branchBId) => {
        owned.branchBId = branchBId;
        expect(owned.branchBId).not.to.equal(owned.branchAId);
        return cy.task<number>("admin:user-id", "branchA", { log: false });
      })
      .then((branchAUserId) => {
        owned.branchAUserId = branchAUserId;
        return cy.request<CategoryCreated>({
          method: "POST",
          url: "/api/categories/createCategory",
          failOnStatusCode: false,
          retryOnNetworkFailure: false,
          body: {
            type: "Category",
            data: {
              name: categoryName,
              slug: categorySlug,
              available: true,
              seoTitle: `عنوان دسته ${suffix}`,
              seoDescription: `شرح دسته ${suffix}`,
              seoKeywords: [`branch-invoice-ownership-${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        if (status === 201) owned.categoryId = body.category.CategoryID;
        expect(status).to.equal(201);
        return cy.request<SubcategoryCreated>({
          method: "POST",
          url: "/api/categories/createSubcategory",
          failOnStatusCode: false,
          retryOnNetworkFailure: false,
          body: {
            type: "Subcategory",
            data: {
              name: subcategoryName,
              slug: subcategorySlug,
              available: true,
              parentCategoryId: owned.categoryId,
              seoTitle: `عنوان زیردسته ${suffix}`,
              seoDescription: `شرح زیردسته ${suffix}`,
              seoKeywords: [`branch-invoice-ownership-sub-${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        if (status === 200) owned.subcategoryId = body.subcategory.CategoryContentId;
        expect(status).to.equal(200);
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          failOnStatusCode: false,
          retryOnNetworkFailure: false,
          body: {
            Type: productName,
            Slug: productSlug,
            Description: `branch-invoice-ownership-${suffix}`,
            CategoryId: owned.categoryId,
            CategoryContentId: String(owned.subcategoryId),
            Available: true,
            Price: String(unitPrice),
            Discount: "0",
            Name: `شرح محصول ${suffix}`,
            SEO_Title: `عنوان محصول ${suffix}`,
            SEO_Description: `شرح محصول ${suffix}`,
          },
        });
      })
      .then(({ status, body }) => {
        if (status === 201) owned.productId = body.ProductId;
        expect(status).to.equal(201);
        return cy.request<BranchProductRow>({
          method: "POST",
          url: `/api/admin/branches/${owned.branchBId}/products`,
          failOnStatusCode: false,
          retryOnNetworkFailure: false,
          body: { productId: owned.productId, quantity: branchBQuantity },
        });
      })
      .then(({ status, body }) => {
        if (status === 201) owned.branchProductId = body.branchproductid;
        expect(status).to.equal(201);
        expect(body).to.include({
          branchproductid: owned.branchProductId,
          branchid: owned.branchBId,
          ProductId: owned.productId,
          quantity: branchBQuantity,
        });
        return loginAs("branchA", owned.branchAUserId);
      })
      .then(() =>
        cy.request<InvoiceCreated>({
          method: "POST",
          url: "/api/admin/invoices",
          failOnStatusCode: false,
          retryOnNetworkFailure: false,
          body: {
            branchId: owned.branchBId,
            invoiceData: {
              Fullname: customerName,
              Phonenumber: "09123456789",
              TotalAmount: unitPrice,
              Date: new Date().toISOString().slice(0, 10),
              UserId: owned.branchAUserId,
              products: [
                {
                  ProductId: owned.productId,
                  quantity: 1,
                  price: unitPrice,
                  total_price: unitPrice,
                },
              ],
            },
          },
        })
      )
      .then(({ status, body }) => {
        if (body.invoice?.Invoiceid) owned.invoiceId = body.invoice.Invoiceid;
        expect(status).to.equal(403);
        return loginAs("admin");
      })
      .then(() =>
        cy
          .request<AdminInvoice[]>({ url: "/api/admin/invoices", log: false })
          .then(({ status, body }) => {
            expect(status).to.equal(200);
            const matchingInvoices = body.filter(
              (invoice) =>
                invoice.Fullname === customerName && invoice.UserId === owned.branchAUserId
            );
            expect(matchingInvoices, "Branch A buyer invoice was not created").to.deep.equal([]);
          })
      )
      .then(() =>
        cy
          .request<BranchProductRow[]>(`/api/admin/branches/${owned.branchBId}/products`, {
            log: false,
          })
          .then(({ status, body }) => {
            expect(status).to.equal(200);
            const fixtureRows = body.filter(
              (row) =>
                row.branchproductid === owned.branchProductId &&
                row.branchid === owned.branchBId &&
                row.ProductId === owned.productId
            );
            expect(fixtureRows).to.have.length(1);
            expect(fixtureRows[0].quantity, "Branch B fixture quantity is unchanged").to.equal(
              branchBQuantity
            );
          })
      );
  });
});
