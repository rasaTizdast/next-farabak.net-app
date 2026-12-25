export {};

type RoleKey = "admin" | "public" | "branchA" | "branchB";
type RoleName = "Admin" | "Public" | "Branch";
type ApiMethod = "GET" | "POST" | "DELETE";
type ApiResult = {
  status: number | null;
  body: unknown;
  bodyText: string;
  transportError: string | null;
};
type ProfileUser = { userId: number; role: string };
type AuthProfile = { user: ProfileUser | null };
type AdminBranchRow = {
  branchid: number;
  UserID: number;
  name: string | null;
  location: string | null;
  specificProductQuantity?: number;
};
type AdminBranchList = { data: AdminBranchRow[] };
type BranchProductRow = {
  branchproductid: number;
  branchid: number;
  ProductId: number;
  quantity: number;
  Type: string;
};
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
type ProductBySlug = {
  ProductId: number;
  Name: string;
  Type: string;
  CategoryId: number;
  CategoryContentId: string;
  productSlug: string;
};
type SeedBranch = {
  branchId: number;
  userId: number;
  name: string | null;
  location: string | null;
  branchProductId: number;
  quantity: number;
  label: "Branch A" | "Branch B";
};
type Fixture = {
  branchA: SeedBranch | null;
  branchB: SeedBranch | null;
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  productId: number;
  productName: string;
  productSlug: string;
  productType: string;
  subcategoryId: number;
  subcategoryName: string;
  subcategorySlug: string;
  suffix: string;
};

const branchAQuantity = 4;
const branchBQuantity = 7;
const cleanupRequestTimeoutMs = 5_000;

function emptyFixture(): Fixture {
  return {
    branchA: null,
    branchB: null,
    categoryId: 0,
    categoryName: "",
    categorySlug: "",
    productId: 0,
    productName: "",
    productSlug: "",
    productType: "",
    subcategoryId: 0,
    subcategoryName: "",
    subcategorySlug: "",
    suffix: "",
  };
}

let fixture = emptyFixture();

function request(
  method: ApiMethod,
  url: string,
  body?: Record<string, unknown>
): Cypress.Chainable<ApiResult> {
  return cy
    .request({
      method,
      url,
      ...(body === undefined ? {} : { body }),
      failOnStatusCode: false,
      retryOnNetworkFailure: false,
      retryOnStatusCodeFailure: false,
      log: false,
    })
    .then<ApiResult>(({ status, body: responseBody }) => ({
      status,
      body: responseBody,
      bodyText:
        typeof responseBody === "string" ? responseBody : JSON.stringify(responseBody ?? null),
      transportError: null,
    }));
}

function cleanupRequest(
  method: ApiMethod,
  url: string,
  body?: Record<string, unknown>
): Cypress.Chainable<ApiResult> {
  return cy.window({ log: false }).then({ timeout: cleanupRequestTimeoutMs + 1_000 }, (win) => {
    const abortController = new win.AbortController();
    const options: RequestInit = {
      cache: "no-store",
      credentials: "include",
      method,
      redirect: "error",
      signal: abortController.signal,
    };
    if (body !== undefined) {
      options.body = JSON.stringify(body);
      options.headers = { "content-type": "application/json" };
    }

    // Native fetch has no retry layer; each cleanup mutation is sent once.
    const timeoutId = win.setTimeout(() => abortController.abort(), cleanupRequestTimeoutMs);
    const finish = (result: ApiResult): ApiResult => {
      win.clearTimeout(timeoutId);
      return result;
    };
    const transportFailure = (error: unknown): ApiResult =>
      finish({
        status: null,
        body: null,
        bodyText: "",
        transportError: error instanceof Error ? error.message : String(error),
      });

    return win.fetch(url, options).then(
      (response): Promise<ApiResult> =>
        response.text().then(
          (bodyText) =>
            finish({
              status: response.status,
              body: bodyText,
              bodyText,
              transportError: null,
            }),
          transportFailure
        ),
      transportFailure
    );
  });
}

function bodyAs<T>(result: ApiResult): T {
  if (typeof result.body === "string") return JSON.parse(result.body) as T;
  return result.body as T;
}

function expectStatus<T>(result: ApiResult, expectedStatus: number, label: string): T {
  expect(result.status, label).to.equal(expectedStatus);
  return bodyAs<T>(result);
}

function clearAuthentication() {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()))
    .then(() => cy.getCookies({ log: false }).should("have.length", 0));
}

function loginAs(role: RoleKey, expectedRole: RoleName): Cypress.Chainable<ProfileUser> {
  return clearAuthentication()
    .then(() => cy.task<{ username: string; password: string }>("admin:credentials", role))
    .then(({ username, password }) =>
      request("POST", "/api/auth/login", { username, password }).then((result) => {
        const login = expectStatus<{ role: string }>(result, 200, `${role} login`);
        expect(login.role, `${role} login role`).to.equal(expectedRole);
      })
    )
    .then(() => request("GET", "/api/auth/profile"))
    .then((result) => {
      const profile = expectStatus<AuthProfile>(result, 200, `${role} live profile`);
      expect(profile.user, `${role} live user`).not.to.equal(null);
      expect(profile.user?.role, `${role} profile role`).to.equal(expectedRole);
      expect(profile.user?.userId, `${role} profile user ID`).to.be.greaterThan(0);
      return profile.user as ProfileUser;
    });
}

function readBranches(): Cypress.Chainable<AdminBranchRow[]> {
  return request("GET", "/api/admin/branches?page=1&limit=100").then((result) => {
    const response = expectStatus<AdminBranchList>(result, 200, "Admin branch list");
    expect(response.data, "Admin branch list data").to.be.an("array");
    return response.data;
  });
}

function discoverSeededBranch(
  branches: AdminBranchRow[],
  user: ProfileUser,
  label: SeedBranch["label"],
  quantity: number
): SeedBranch {
  const matches = branches.filter((branch) => branch.UserID === user.userId);
  expect(matches, `${label} branch linked to live profile user`).to.have.length(1);
  const branch = matches[0];
  expect(branch.branchid, `${label} branch ID`).to.be.greaterThan(0);
  expect(
    branch.name === null || branch.name.length > 0,
    `${label} branch name is null or nonempty`
  ).to.equal(true);
  expect(
    branch.location === null || branch.location.length > 0,
    `${label} branch location is null or nonempty`
  ).to.equal(true);
  return {
    branchId: branch.branchid,
    userId: user.userId,
    name: branch.name,
    location: branch.location,
    branchProductId: 0,
    quantity,
    label,
  };
}

function assertNoFixtureDisclosure(bodyText: string, label: string) {
  [fixture.productSlug, fixture.productType, fixture.productName].forEach((value) => {
    if (value) expect(bodyText, `${label} disclosure`).not.to.include(value);
  });
  [fixture.branchA, fixture.branchB].forEach((branch) => {
    if (!branch) return;
    [branch.name, branch.location].forEach((value) => {
      if (typeof value === "string" && value.trim().length > 0) {
        expect(bodyText, `${label} ${branch.label} identity disclosure`).not.to.include(value);
      }
    });
    [branch.branchId, branch.userId].forEach((id) => {
      const exactId = new RegExp(`(^|[^0-9])${id}([^0-9]|$)`);
      expect(bodyText, `${label} ${branch.label} identity ID disclosure`).not.to.match(exactId);
    });
  });
  if (fixture.productId) {
    const exactProductId = new RegExp(`(^|[^0-9])${fixture.productId}([^0-9]|$)`);
    expect(bodyText, `${label} product ID disclosure`).not.to.match(exactProductId);
  }
}

function assertDeniedReads(status: 401 | 403, label: string, checkDisclosure: boolean) {
  const routes = [
    `/api/admin/branches?page=1&limit=100&productId=${fixture.productId}`,
    `/api/admin/branches/product-quantity/${fixture.productId}`,
  ];
  const visit = (index: number): Cypress.Chainable<null> => {
    const url = routes[index];
    if (!url) return cy.wrap(null, { log: false });
    return request("GET", url).then((result) => {
      expectStatus<unknown>(result, status, `${label} GET ${url}`);
      if (checkDisclosure) assertNoFixtureDisclosure(result.bodyText, `${label} GET ${url}`);
      return visit(index + 1);
    });
  };
  return visit(0);
}

function assertAdminAggregates() {
  const expectedRows = [fixture.branchA, fixture.branchB];
  return request("GET", `/api/admin/branches?page=1&limit=100&productId=${fixture.productId}`)
    .then((result) => {
      const response = expectStatus<AdminBranchList>(
        result,
        200,
        "Admin product-filtered branch list"
      );
      expect(response.data, "branches carrying exact product").to.have.length(2);
      expectedRows.forEach((seeded) => {
        expect(seeded, "seeded branch fixture").not.to.equal(null);
        const branch = response.data.find((row) => row.branchid === seeded?.branchId);
        expect(branch, `${seeded?.label} product branch row`).not.to.equal(undefined);
        expect(branch).to.include({
          branchid: seeded?.branchId,
          UserID: seeded?.userId,
          specificProductQuantity: seeded?.quantity,
        });
        if (seeded?.name && seeded.name.trim().length > 0) {
          expect(branch?.name, `${seeded.label} branch name`).to.equal(seeded.name);
        }
        if (seeded?.location && seeded.location.trim().length > 0) {
          expect(branch?.location, `${seeded.label} branch location`).to.equal(seeded.location);
        }
      });
    })
    .then(() => request("GET", `/api/admin/branches/product-quantity/${fixture.productId}`))
    .then((result) => {
      const aggregate = expectStatus<{ productId: number; totalQuantity: number }>(
        result,
        200,
        "Admin product quantity aggregate"
      );
      expect(aggregate).to.deep.equal({
        productId: fixture.productId,
        totalQuantity: branchAQuantity + branchBQuantity,
      });
    });
}

function assertExactStock(branch: SeedBranch): Cypress.Chainable<BranchProductRow> {
  return request("GET", `/api/admin/branches/${branch.branchId}/products`).then((result) => {
    const rows = expectStatus<BranchProductRow[]>(result, 200, `${branch.label} stock readback`);
    const matches = rows.filter(
      (row) => row.branchid === branch.branchId && row.ProductId === fixture.productId
    );
    expect(matches, `${branch.label} exact stock rows`).to.have.length(1);
    const row = matches[0];
    expect(row).to.include({
      branchproductid: branch.branchProductId,
      branchid: branch.branchId,
      ProductId: fixture.productId,
      quantity: branch.quantity,
      Type: fixture.productType,
    });
    return row;
  });
}

function recordCleanupFailure(failures: string[], label: string, reason: string) {
  failures.push(`${label}: ${reason}`);
}

function cleanupBody<T>(result: ApiResult, label: string, failures: string[]): T | null {
  try {
    return bodyAs<T>(result);
  } catch (error) {
    recordCleanupFailure(
      failures,
      label,
      `invalid response body: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

function loginAsAdminForCleanup(failures: string[]): Cypress.Chainable<boolean> {
  return clearAuthentication()
    .then(() => cy.task<{ username: string; password: string }>("admin:credentials", "admin"))
    .then(({ username, password }) =>
      cleanupRequest("POST", "/api/auth/login", { username, password }).then<boolean>(
        (loginResult) => {
          if (loginResult.transportError !== null) {
            recordCleanupFailure(
              failures,
              "Admin cleanup login",
              `transport error: ${loginResult.transportError}`
            );
            return cy.wrap(false, { log: false });
          }
          if (loginResult.status !== 200) {
            recordCleanupFailure(
              failures,
              "Admin cleanup login",
              `expected HTTP 200, received ${String(loginResult.status)}`
            );
            return cy.wrap(false, { log: false });
          }
          const login = cleanupBody<{ role: string }>(loginResult, "Admin cleanup login", failures);
          if (login?.role !== "Admin") {
            if (login)
              recordCleanupFailure(
                failures,
                "Admin cleanup login",
                "authenticated role was not Admin"
              );
            return cy.wrap(false, { log: false });
          }

          return cleanupRequest("GET", "/api/auth/profile").then<boolean>((profileResult) => {
            if (profileResult.transportError !== null) {
              recordCleanupFailure(
                failures,
                "Admin cleanup profile",
                `transport error: ${profileResult.transportError}`
              );
              return cy.wrap(false, { log: false });
            }
            if (profileResult.status !== 200) {
              recordCleanupFailure(
                failures,
                "Admin cleanup profile",
                `expected HTTP 200, received ${String(profileResult.status)}`
              );
              return cy.wrap(false, { log: false });
            }
            const profile = cleanupBody<AuthProfile>(
              profileResult,
              "Admin cleanup profile",
              failures
            );
            if (profile?.user?.role !== "Admin" || !(profile.user.userId > 0)) {
              if (profile) {
                recordCleanupFailure(
                  failures,
                  "Admin cleanup profile",
                  "live profile did not confirm an Admin identity"
                );
              }
              return cy.wrap(false, { log: false });
            }
            return cy.wrap(true, { log: false });
          });
        }
      )
    );
}

function cleanupRead<T>(
  url: string,
  label: string,
  failures: string[]
): Cypress.Chainable<T | null> {
  return cleanupRequest("GET", url).then((result) => {
    if (result.transportError !== null) {
      recordCleanupFailure(failures, label, `transport error: ${result.transportError}`);
      return cy.wrap<T | null>(null, { log: false });
    }
    if (result.status !== 200) {
      recordCleanupFailure(failures, label, `expected HTTP 200, received ${String(result.status)}`);
      return cy.wrap<T | null>(null, { log: false });
    }
    return cy.wrap<T | null>(cleanupBody<T>(result, label, failures), { log: false });
  });
}

function recoverCategoryIds(failures: string[]): Cypress.Chainable<null> {
  return cleanupRead<CategoryIndexRow[]>(
    "/api/categories/getAll",
    "category ownership read",
    failures
  ).then((categories) => {
    if (!categories) return cy.wrap(null, { log: false });
    const categoryMatches = categories.filter(
      (category) => category.Slug === fixture.categorySlug && category.Name === fixture.categoryName
    );
    if (categoryMatches.length > 1) {
      recordCleanupFailure(
        failures,
        "category ownership",
        "unique slug and name matched multiple rows"
      );
      fixture.categoryId = 0;
      fixture.subcategoryId = 0;
      return cy.wrap(null, { log: false });
    }
    const category = categoryMatches[0];
    if (!category) {
      if (fixture.categoryId || fixture.subcategoryId) {
        recordCleanupFailure(
          failures,
          "category ownership",
          "captured category hierarchy was not found"
        );
      }
      fixture.categoryId = 0;
      fixture.subcategoryId = 0;
      return cy.wrap(null, { log: false });
    }
    if (fixture.categoryId && fixture.categoryId !== category.CategoryID) {
      recordCleanupFailure(
        failures,
        "category ownership",
        "captured ID did not match unique slug and name"
      );
      fixture.categoryId = 0;
      fixture.subcategoryId = 0;
      return cy.wrap(null, { log: false });
    }
    fixture.categoryId = category.CategoryID;

    const subcategoryMatches = category.Subcategories.filter(
      (subcategory) =>
        subcategory.CategoryID === fixture.categoryId &&
        subcategory.Slug === fixture.subcategorySlug &&
        subcategory.Name === fixture.subcategoryName
    );
    if (subcategoryMatches.length > 1) {
      recordCleanupFailure(
        failures,
        "subcategory ownership",
        "unique parent, slug, and name matched multiple rows"
      );
      fixture.subcategoryId = 0;
      return cy.wrap(null, { log: false });
    }
    const subcategory = subcategoryMatches[0];
    if (!subcategory) {
      if (fixture.subcategoryId) {
        recordCleanupFailure(
          failures,
          "subcategory ownership",
          "captured subcategory was not found"
        );
      }
      fixture.subcategoryId = 0;
      return cy.wrap(null, { log: false });
    }
    const subcategoryId = Number(subcategory.CategoryContentId);
    if (fixture.subcategoryId && fixture.subcategoryId !== subcategoryId) {
      recordCleanupFailure(
        failures,
        "subcategory ownership",
        "captured ID did not match unique parent, slug, and name"
      );
      fixture.subcategoryId = 0;
      return cy.wrap(null, { log: false });
    }
    fixture.subcategoryId = subcategoryId;
    return cy.wrap(null, { log: false });
  });
}

function exactProduct(product: ProductBySlug, failures: string[]): boolean {
  const matches =
    product.productSlug === fixture.productSlug &&
    product.Type === fixture.productType &&
    product.Name === fixture.productName &&
    product.CategoryId === fixture.categoryId &&
    String(product.CategoryContentId) === String(fixture.subcategoryId);
  if (!matches) {
    recordCleanupFailure(
      failures,
      "product ownership",
      "product did not match exact slug, name, and category IDs"
    );
    return false;
  }
  if (fixture.productId && fixture.productId !== product.ProductId) {
    recordCleanupFailure(
      failures,
      "product ownership",
      "captured ID did not match exact slug and name"
    );
    return false;
  }
  fixture.productId = product.ProductId;
  return true;
}

function recoverProduct(
  failures: string[]
): Cypress.Chainable<{ exact: boolean; absent: boolean }> {
  return cleanupRequest("GET", `/api/products/getProductBySlug/${fixture.productSlug}`).then(
    (result) => {
      if (result.transportError !== null) {
        recordCleanupFailure(
          failures,
          "product ownership read",
          `transport error: ${result.transportError}`
        );
        return { exact: false, absent: false };
      }
      if (result.status === 404) {
        if (fixture.productId) {
          recordCleanupFailure(
            failures,
            "product ownership",
            "captured ID had no exact slug match"
          );
        }
        fixture.productId = 0;
        return { exact: false, absent: true };
      }
      if (result.status !== 200) {
        recordCleanupFailure(
          failures,
          "product ownership read",
          `expected HTTP 200 or 404, received ${String(result.status)}`
        );
        return { exact: false, absent: false };
      }
      const product = cleanupBody<ProductBySlug>(result, "product ownership read", failures);
      if (!product) return { exact: false, absent: false };
      const exact = exactProduct(product, failures);
      return { exact, absent: false };
    }
  );
}

function branchIdentityStillMatches(
  branch: SeedBranch,
  failures: string[]
): Cypress.Chainable<boolean> {
  return cleanupRead<AdminBranchList>(
    "/api/admin/branches?page=1&limit=100",
    `${branch.label} identity read before stock cleanup`,
    failures
  ).then((response) => {
    if (!response) return cy.wrap(false, { log: false });
    const matches = response.data.filter((row) => row.branchid === branch.branchId);
    const exact =
      matches.length === 1 &&
      matches[0]?.UserID === branch.userId &&
      matches[0]?.name === branch.name &&
      matches[0]?.location === branch.location;
    if (!exact) {
      recordCleanupFailure(
        failures,
        `${branch.label} identity`,
        "live branch row no longer matched verified profile data"
      );
    }
    return cy.wrap(exact, { log: false });
  });
}

function cleanupStock(
  branch: SeedBranch | null,
  productExact: boolean,
  adminReady: boolean,
  failures: string[]
): Cypress.Chainable<boolean> {
  if (!branch) return cy.wrap(true, { log: false });
  if (!productExact || !fixture.productId) {
    if (!fixture.productId) return cy.wrap(true, { log: false });
    recordCleanupFailure(
      failures,
      `${branch.label} stock cleanup`,
      "product ownership was not proven"
    );
    return cy.wrap(false, { log: false });
  }
  if (!adminReady) {
    recordCleanupFailure(
      failures,
      `${branch.label} stock cleanup`,
      "Admin cleanup identity was not verified"
    );
    return cy.wrap(false, { log: false });
  }
  return branchIdentityStillMatches(branch, failures).then((branchExact) => {
    if (!branchExact) return cy.wrap(false, { log: false });
    return cleanupRead<BranchProductRow[]>(
      `/api/admin/branches/${branch.branchId}/products`,
      `${branch.label} stock ownership read`,
      failures
    ).then((rows) => {
      if (!rows) return cy.wrap(false, { log: false });
      const matches = rows.filter(
        (row) => row.branchid === branch.branchId && row.ProductId === fixture.productId
      );
      if (matches.length === 0) return cy.wrap(true, { log: false });
      if (matches.length !== 1 || matches[0]?.Type !== fixture.productType) {
        recordCleanupFailure(
          failures,
          `${branch.label} stock ownership`,
          "stock row was not unique and exact"
        );
        return cy.wrap(false, { log: false });
      }
      const stock = matches[0];
      if (branch.branchProductId && stock.branchproductid !== branch.branchProductId) {
        recordCleanupFailure(
          failures,
          `${branch.label} stock ownership`,
          "captured row ID did not match exact branch and product"
        );
        return cy.wrap(false, { log: false });
      }
      branch.branchProductId = stock.branchproductid;
      return cleanupRequest(
        "DELETE",
        `/api/admin/branches/${branch.branchId}/products/${fixture.productId}`
      )
        .then((result) => {
          if (result.transportError !== null) {
            recordCleanupFailure(
              failures,
              `${branch.label} stock cleanup`,
              `transport error: ${result.transportError}`
            );
          } else if (result.status !== 200 && result.status !== 404) {
            recordCleanupFailure(
              failures,
              `${branch.label} stock cleanup`,
              `expected HTTP 200 or 404, received ${String(result.status)}`
            );
          }
          return cleanupRead<BranchProductRow[]>(
            `/api/admin/branches/${branch.branchId}/products`,
            `${branch.label} stock absence read`,
            failures
          );
        })
        .then((remainingRows) => {
          if (!remainingRows) return cy.wrap(false, { log: false });
          const remains = remainingRows.some(
            (row) => row.branchid === branch.branchId && row.ProductId === fixture.productId
          );
          if (remains) {
            recordCleanupFailure(
              failures,
              `${branch.label} stock absence`,
              "exact test-owned stock row remains"
            );
          }
          return cy.wrap(!remains, { log: false });
        });
    });
  });
}

function cleanupProduct(
  canDelete: boolean,
  adminReady: boolean,
  failures: string[]
): Cypress.Chainable<boolean> {
  return cleanupRequest("GET", `/api/products/getProductBySlug/${fixture.productSlug}`).then(
    (result) => {
      if (result.transportError !== null) {
        recordCleanupFailure(
          failures,
          "product cleanup ownership read",
          `transport error: ${result.transportError}`
        );
        return cy.wrap(false, { log: false });
      }
      if (result.status === 404) return cy.wrap(true, { log: false });
      if (result.status !== 200) {
        recordCleanupFailure(
          failures,
          "product cleanup ownership read",
          `expected HTTP 200 or 404, received ${String(result.status)}`
        );
        return cy.wrap(false, { log: false });
      }
      const product = cleanupBody<ProductBySlug>(
        result,
        "product cleanup ownership read",
        failures
      );
      if (!product) return cy.wrap(false, { log: false });
      const exact = exactProduct(product, failures);
      if (!exact || !canDelete || !adminReady) {
        if (exact && (!canDelete || !adminReady)) {
          recordCleanupFailure(
            failures,
            "product cleanup",
            !canDelete
              ? "one or both exact stock rows could not be cleared"
              : "Admin cleanup identity was not verified"
          );
        }
        return cy.wrap(false, { log: false });
      }
      return cleanupRequest("DELETE", `/api/admin/products/${fixture.productId}`).then(
        (deleteResult) => {
          if (deleteResult.transportError !== null) {
            recordCleanupFailure(
              failures,
              "product cleanup",
              `transport error: ${deleteResult.transportError}`
            );
          } else if (deleteResult.status !== 200 && deleteResult.status !== 404) {
            recordCleanupFailure(
              failures,
              "product cleanup",
              `expected HTTP 200 or 404, received ${String(deleteResult.status)}`
            );
          }
          return cleanupRequest(
            "GET",
            `/api/products/getProductBySlug/${fixture.productSlug}`
          ).then((absence) => {
            if (absence.transportError !== null) {
              recordCleanupFailure(
                failures,
                "product absence",
                `transport error: ${absence.transportError}`
              );
              return cy.wrap(false, { log: false });
            }
            if (absence.status !== 404) {
              recordCleanupFailure(
                failures,
                "product absence",
                `expected HTTP 404, received ${String(absence.status)}`
              );
              return cy.wrap(false, { log: false });
            }
            return cy.wrap(true, { log: false });
          });
        }
      );
    }
  );
}

function exactCategoryMatches(
  categories: CategoryIndexRow[],
  failures: string[],
  allowVerifiedSubcategoryAbsence = false
) {
  const matches = categories.filter(
    (category) => category.Slug === fixture.categorySlug && category.Name === fixture.categoryName
  );
  if (matches.length > 1) {
    recordCleanupFailure(
      failures,
      "category cleanup ownership",
      "unique slug and name matched multiple categories"
    );
    return null;
  }
  const category = matches[0];
  if (!category) {
    if (fixture.categoryId || fixture.subcategoryId) {
      recordCleanupFailure(
        failures,
        "category absence",
        "captured category hierarchy was not present in the independent read"
      );
    }
    return null;
  }
  if (fixture.categoryId && category.CategoryID !== fixture.categoryId) {
    recordCleanupFailure(
      failures,
      "category cleanup ownership",
      "captured category ID did not match exact slug and name"
    );
    return null;
  }
  const subcategories = category.Subcategories.filter(
    (subcategory) =>
      subcategory.CategoryID === category.CategoryID &&
      subcategory.Slug === fixture.subcategorySlug &&
      subcategory.Name === fixture.subcategoryName
  );
  if (subcategories.length > 1) {
    recordCleanupFailure(
      failures,
      "subcategory cleanup ownership",
      "unique parent, slug, and name matched multiple rows"
    );
    return null;
  }
  const subcategory = subcategories[0] ?? null;
  if (
    subcategory &&
    fixture.subcategoryId &&
    Number(subcategory.CategoryContentId) !== fixture.subcategoryId
  ) {
    recordCleanupFailure(
      failures,
      "subcategory cleanup ownership",
      "captured subcategory ID did not match exact parent, slug, and name"
    );
    return null;
  }
  if (!subcategory && fixture.subcategoryId) {
    if (allowVerifiedSubcategoryAbsence) {
      fixture.subcategoryId = 0;
      return { category, subcategory };
    }
    recordCleanupFailure(
      failures,
      "subcategory absence",
      "captured subcategory ID was not present in the independent read"
    );
    return null;
  }
  return { category, subcategory };
}

function cleanupCategories(
  productAbsent: boolean,
  adminReady: boolean,
  failures: string[]
): Cypress.Chainable<null> {
  return cleanupRead<CategoryIndexRow[]>(
    "/api/categories/getAll",
    "category hierarchy cleanup read",
    failures
  ).then((categories) => {
    if (!categories) return cy.wrap(null, { log: false });
    const owned = exactCategoryMatches(categories, failures);
    if (!owned) return cy.wrap(null, { log: false });
    if (!productAbsent) {
      recordCleanupFailure(
        failures,
        "category cleanup",
        "product absence was not proven; owned hierarchy was retained"
      );
      return cy.wrap(null, { log: false });
    }
    if (!adminReady) {
      recordCleanupFailure(
        failures,
        "category cleanup",
        "Admin cleanup identity was not verified; owned hierarchy was retained"
      );
      return cy.wrap(null, { log: false });
    }
    const removeSubcategory = owned.subcategory
      ? cleanupRequest("DELETE", "/api/categories/delete", {
          subCategoryId: Number(owned.subcategory.CategoryContentId),
        }).then<null>((result) => {
          if (result.transportError !== null) {
            recordCleanupFailure(
              failures,
              "subcategory cleanup",
              `transport error: ${result.transportError}`
            );
          } else if (result.status !== 200 && result.status !== 404) {
            recordCleanupFailure(
              failures,
              "subcategory cleanup",
              `expected HTTP 200 or 404, received ${String(result.status)}`
            );
          } else {
            fixture.subcategoryId = 0;
          }
          return cy.wrap(null, { log: false });
        })
      : cy.wrap<null>(null, { log: false });

    return removeSubcategory
      .then(() =>
        cleanupRead<CategoryIndexRow[]>(
          "/api/categories/getAll",
          "subcategory cleanup verification read",
          failures
        )
      )
      .then((afterSubcategory) => {
        if (!afterSubcategory) return cy.wrap(null, { log: false });
        const current = exactCategoryMatches(afterSubcategory, failures, true);
        if (!current) return cy.wrap(null, { log: false });
        if (current.subcategory) {
          recordCleanupFailure(
            failures,
            "subcategory absence",
            "exact test-owned subcategory remains"
          );
          return cy.wrap(null, { log: false });
        }
        return cleanupRead<CategoryIndexRow[]>(
          "/api/categories/getAll",
          "category pre-delete ownership read",
          failures
        ).then((beforeCategoryDelete) => {
          if (!beforeCategoryDelete) return cy.wrap(null, { log: false });
          const categoryBeforeDelete = exactCategoryMatches(beforeCategoryDelete, failures);
          if (!categoryBeforeDelete || categoryBeforeDelete.subcategory) {
            if (categoryBeforeDelete?.subcategory) {
              recordCleanupFailure(
                failures,
                "category cleanup",
                "owned subcategory remains; category deletion skipped"
              );
            }
            return cy.wrap(null, { log: false });
          }
          return cleanupRequest("DELETE", "/api/categories/delete", {
            categoryId: categoryBeforeDelete.category.CategoryID,
          })
            .then((result) => {
              if (result.transportError !== null) {
                recordCleanupFailure(
                  failures,
                  "category cleanup",
                  `transport error: ${result.transportError}`
                );
              } else if (result.status !== 200 && result.status !== 404) {
                recordCleanupFailure(
                  failures,
                  "category cleanup",
                  `expected HTTP 200 or 404, received ${String(result.status)}`
                );
              }
              return cleanupRead<CategoryIndexRow[]>(
                "/api/categories/getAll",
                "category absence read",
                failures
              );
            })
            .then((remainingCategories) => {
              if (!remainingCategories) return cy.wrap(null, { log: false });
              const categoryRemains = remainingCategories.some(
                (category) =>
                  category.Slug === fixture.categorySlug && category.Name === fixture.categoryName
              );
              const subcategoryRemains = remainingCategories.some(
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
                  "category hierarchy absence",
                  "exact test-owned category or subcategory remains"
                );
              }
              return cy.wrap(null, { log: false });
            });
        });
      });
  });
}

describe("Admin branch inventory aggregate authorization over same-origin HTTP", () => {
  beforeEach(() => {
    fixture = emptyFixture();
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
    cy.visit("/");
  });

  afterEach(() => {
    if (!fixture.categorySlug && !fixture.productSlug) return;
    const failures: string[] = [];
    const cleanupOwnedFixtures = (adminReady: boolean) =>
      recoverCategoryIds(failures)
        .then(() => recoverProduct(failures))
        .then((product) =>
          cleanupStock(fixture.branchA, product.exact, adminReady, failures).then((branchAAbsent) =>
            cleanupStock(fixture.branchB, product.exact, adminReady, failures).then(
              (branchBAbsent) => ({ branchAAbsent, branchBAbsent })
            )
          )
        )
        .then(({ branchAAbsent, branchBAbsent }) =>
          cleanupProduct(branchAAbsent && branchBAbsent, adminReady, failures).then(
            (productAbsent) => cleanupCategories(productAbsent, adminReady, failures)
          )
        );

    return loginAsAdminForCleanup(failures)
      .then(cleanupOwnedFixtures)
      .then(() => {
        expect(failures, "exact fixture cleanup").to.deep.equal([]);
        return cy.wrap(null, { log: false });
      });
  });

  it("denies Public and Branch A access to the branch list and product quantity aggregate", () => {
    fixture.suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    fixture.categorySlug = `e2ebragg${fixture.suffix}`;
    fixture.categoryName = `دسته تجمیع شعب ${fixture.suffix}`;
    fixture.subcategorySlug = `e2ebraggsub${fixture.suffix}`;
    fixture.subcategoryName = `زیردسته تجمیع شعب ${fixture.suffix}`;
    fixture.productSlug = `e2ebraggproduct${fixture.suffix}`;
    fixture.productType = `نوع محصول تجمیع شعب ${fixture.suffix}`;
    fixture.productName = `نام محصول تجمیع شعب ${fixture.suffix}`;

    let branchAProfile: ProfileUser;
    let branchBProfile: ProfileUser;
    cy.visit("/");
    loginAs("branchA", "Branch")
      .then((profile) => {
        branchAProfile = profile;
        return loginAs("branchB", "Branch");
      })
      .then((profile) => {
        branchBProfile = profile;
        expect(branchAProfile.userId, "distinct seeded branch users").not.to.equal(profile.userId);
        return loginAs("admin", "Admin");
      })
      .then((adminProfile) => {
        expect(
          adminProfile.userId,
          "Admin identity is distinct from branch identities"
        ).not.to.be.oneOf([branchAProfile.userId, branchBProfile.userId]);
        return readBranches();
      })
      .then((branches) => {
        fixture.branchA = discoverSeededBranch(
          branches,
          branchAProfile,
          "Branch A",
          branchAQuantity
        );
        fixture.branchB = discoverSeededBranch(
          branches,
          branchBProfile,
          "Branch B",
          branchBQuantity
        );
        expect(fixture.branchA.branchId, "distinct seeded branch IDs").not.to.equal(
          fixture.branchB.branchId
        );
        return request("POST", "/api/categories/createCategory", {
          type: "Category",
          data: {
            name: fixture.categoryName,
            slug: fixture.categorySlug,
            available: true,
            seoTitle: fixture.categoryName,
            seoDescription: fixture.categoryName,
            seoKeywords: [fixture.suffix],
          },
        });
      })
      .then((result) => {
        const created = expectStatus<{ category: { CategoryID: number } }>(
          result,
          201,
          "test category create"
        );
        fixture.categoryId = created.category.CategoryID;
        expect(fixture.categoryId, "test category ID").to.be.greaterThan(0);
        return request("POST", "/api/categories/createSubcategory", {
          type: "Subcategory",
          data: {
            name: fixture.subcategoryName,
            slug: fixture.subcategorySlug,
            available: true,
            parentCategoryId: fixture.categoryId,
            seoTitle: fixture.subcategoryName,
            seoDescription: fixture.subcategoryName,
            seoKeywords: [fixture.suffix],
          },
        });
      })
      .then((result) => {
        const created = expectStatus<{ subcategory: { CategoryContentId: number | string } }>(
          result,
          200,
          "test subcategory create"
        );
        fixture.subcategoryId = Number(created.subcategory.CategoryContentId);
        expect(fixture.subcategoryId, "test subcategory ID").to.be.greaterThan(0);
        return request("POST", "/api/admin/products/createNewProduct", {
          Type: fixture.productType,
          Slug: fixture.productSlug,
          Description: `branch-aggregate-${fixture.suffix}`,
          CategoryId: fixture.categoryId,
          CategoryContentId: String(fixture.subcategoryId),
          Available: true,
          Price: "1",
          Discount: "0",
          Name: fixture.productName,
          SEO_Title: fixture.productName,
          SEO_Description: fixture.productType,
        });
      })
      .then((result) => {
        const created = expectStatus<{ ProductId: number }>(result, 201, "test product create");
        fixture.productId = created.ProductId;
        expect(fixture.productId, "test product ID").to.be.greaterThan(0);
        return request("POST", `/api/admin/branches/${fixture.branchA?.branchId}/products`, {
          productId: fixture.productId,
          quantity: branchAQuantity,
        });
      })
      .then((result) => {
        const stock = expectStatus<BranchProductRow>(result, 201, "Branch A stock assignment");
        expect(stock).to.include({
          branchid: fixture.branchA?.branchId,
          ProductId: fixture.productId,
          quantity: branchAQuantity,
        });
        if (fixture.branchA) fixture.branchA.branchProductId = stock.branchproductid;
        return request("POST", `/api/admin/branches/${fixture.branchB?.branchId}/products`, {
          productId: fixture.productId,
          quantity: branchBQuantity,
        });
      })
      .then((result) => {
        const stock = expectStatus<BranchProductRow>(result, 201, "Branch B stock assignment");
        expect(stock).to.include({
          branchid: fixture.branchB?.branchId,
          ProductId: fixture.productId,
          quantity: branchBQuantity,
        });
        if (fixture.branchB) fixture.branchB.branchProductId = stock.branchproductid;
        return request("GET", `/api/products/getProductBySlug/${fixture.productSlug}`);
      })
      .then((result) => {
        const product = expectStatus<ProductBySlug>(result, 200, "fixture product identity read");
        expect(product).to.include({
          ProductId: fixture.productId,
          Name: fixture.productName,
          Type: fixture.productType,
          CategoryId: fixture.categoryId,
          CategoryContentId: String(fixture.subcategoryId),
          productSlug: fixture.productSlug,
        });
        return assertExactStock(fixture.branchA!);
      })
      .then(() => assertExactStock(fixture.branchB!))
      .then(() => assertAdminAggregates())
      .then(() => clearAuthentication())
      .then(() => assertDeniedReads(401, "anonymous", false))
      .then(() => loginAs("public", "Public"))
      .then(() => assertDeniedReads(403, "Public", true))
      .then(() => loginAs("branchA", "Branch"))
      .then((profile) => {
        expect(profile.userId, "Branch A denial uses the live seeded identity").to.equal(
          branchAProfile.userId
        );
        return assertDeniedReads(403, "Branch A", true);
      })
      .then(() => loginAs("admin", "Admin"))
      .then(() => assertExactStock(fixture.branchA!))
      .then(() => assertExactStock(fixture.branchB!))
      .then(() => assertAdminAggregates());
  });
});
