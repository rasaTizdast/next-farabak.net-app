export {};

type RoleKey = "admin" | "public" | "branchA";
type RoleName = "Admin" | "Public" | "Branch";
type ApiMethod = "GET" | "POST" | "PUT" | "DELETE";
type AuthProfile = { user: { userId: number; role: string } | null };
type CategoryCreated = { category: { CategoryID: number; Name: string; Slug: string } };
type SubcategoryCreated = {
  subcategory: {
    CategoryContentId: number | string;
    CategoryID: number;
    Name: string;
    Slug: string;
  };
};
type ProductCreated = { ProductId: number; Type: string; Slug: string; Name: string };
type ProductBySlug = {
  ProductId: number;
  Type: string;
  productSlug: string;
  Name: string;
};
type AdminProductRow = { ProductId: number; Type: string; Name: string };
type GradeRow = {
  ProductGradeId: number;
  ProductId: number;
  Grade: string;
  Price: number | string;
  discount: number | string;
};
type CategoryRow = {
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
type CleanupResponse = {
  status: number | null;
  bodyText: string;
  transportError: string | null;
};
type TestContent = {
  suffix: string;
  categoryName: string;
  categorySlug: string;
  subcategoryName: string;
  subcategorySlug: string;
  productName: string;
  productSlug: string;
  productType: string;
  productDescription: string;
};
type OwnedFixtures = {
  categoryId: number;
  subcategoryId: number;
  productId: number;
  gradeId: number;
  gradePostAttempted: boolean;
  adminCredentials: { username: string; password: string } | undefined;
  content: TestContent | undefined;
};

const expectedRoles: Record<RoleKey, RoleName> = {
  admin: "Admin",
  public: "Public",
  branchA: "Branch",
};

const owned: OwnedFixtures = {
  categoryId: 0,
  subcategoryId: 0,
  productId: 0,
  gradeId: 0,
  gradePostAttempted: false,
  adminCredentials: undefined,
  content: undefined,
};

function apiRequest<T = unknown>(
  method: ApiMethod,
  url: string,
  body?: unknown
): Cypress.Chainable<Cypress.Response<T>> {
  return cy.request<T>({
    method,
    url,
    ...(body === undefined ? {} : { body }),
    failOnStatusCode: false,
    retryOnNetworkFailure: false,
    retryOnStatusCodeFailure: false,
    followRedirect: false,
    log: false,
  });
}

function responseText(body: unknown) {
  return typeof body === "string" ? body : JSON.stringify(body ?? null);
}

function clearAuthentication() {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()));
}

function verifyLiveProfile(expectedUserId: number, expectedRole: RoleName) {
  return apiRequest<AuthProfile>("GET", "/api/auth/profile").then(({ status, body }) => {
    expect(status, `${expectedRole} live profile status`).to.equal(200);
    expect(body.user, `${expectedRole} live profile user`).not.to.equal(null);
    expect(body.user?.userId, `${expectedRole} live seeded user ID`).to.equal(expectedUserId);
    expect(body.user?.role, `${expectedRole} live seeded role`).to.equal(expectedRole);
  });
}

function loginAs(role: RoleKey) {
  const expectedRole = expectedRoles[role];
  return clearAuthentication()
    .then(() => cy.task<number>("admin:user-id", role, { log: false }))
    .then((userId) =>
      cy
        .task<string>("admin:user-role", role, { log: false })
        .then((databaseRole) => {
          expect(databaseRole, `${role} seeded database role`).to.equal(expectedRole);
          return cy.task<{ username: string; password: string }>("admin:credentials", role, {
            log: false,
          });
        })
        .then((credentials) => {
          if (role === "admin") owned.adminCredentials = credentials;
          return apiRequest<{ role: string }>("POST", "/api/auth/login", credentials).then(
            ({ status, body }) => {
              expect(status, `${role} login status`).to.equal(200);
              expect(body.role, `${role} login role`).to.equal(expectedRole);
              return verifyLiveProfile(userId, expectedRole);
            }
          );
        })
    );
}

function verifyAnonymousProfile() {
  return clearAuthentication().then(() =>
    apiRequest<AuthProfile>("GET", "/api/auth/profile").then(({ status, body }) => {
      expect(status, "anonymous profile status").to.equal(200);
      expect(body.user, "anonymous profile identity").to.equal(null);
    })
  );
}

function productBody(content: TestContent) {
  return {
    Type: content.productType,
    Slug: content.productSlug,
    Description: content.productDescription,
    CategoryId: owned.categoryId,
    CategoryContentId: String(owned.subcategoryId),
    Available: true,
    Price: "0",
    Discount: "0",
    Name: content.productName,
    SEO_Title: `Grade authorization ${content.suffix}`,
    SEO_Description: `Unique grade authorization fixture ${content.suffix}`,
  };
}

function gradeMutationBody(grade: string, price: number, discount: number) {
  return { grade, price, discount };
}

function gradeListUrl(productId: number) {
  return `/api/products/grades?productId=${productId}`;
}

function readExactGrade(
  label: string,
  expected: { grade: string; price: number; discount: number }
) {
  return apiRequest<GradeRow[]>("GET", gradeListUrl(owned.productId)).then(({ status, body }) => {
    expect(status, `${label} Admin grade list status; body: ${responseText(body)}`).to.equal(200);
    expect(body, `${label} Admin grade list body`).to.be.an("array");
    const matches = body.filter((row) => row.ProductGradeId === owned.gradeId);
    expect(matches, `${label} exact ProductGradeId`).to.have.length(1);
    expect(matches[0], `${label} exact grade row`).to.include({
      ProductGradeId: owned.gradeId,
      ProductId: owned.productId,
      Grade: expected.grade,
    });
    expect(Number(matches[0].Price), `${label} exact grade price`).to.equal(expected.price);
    expect(Number(matches[0].discount), `${label} exact grade discount`).to.equal(
      expected.discount
    );
  });
}

function assertNoFixtureEcho(body: unknown, label: string) {
  const bodyText = responseText(body);
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);
  expect(bodyText, `${label} no unique fixture suffix`).not.to.include(content!.suffix);
  if (owned.productId > 0) {
    expect(bodyText, `${label} no exact ProductId`).not.to.include(String(owned.productId));
  }
  if (owned.gradeId > 0) {
    expect(bodyText, `${label} no exact ProductGradeId`).not.to.include(String(owned.gradeId));
  }
}

function expectDeniedUpdate(expectedStatus: 401 | 403, label: string) {
  return apiRequest(
    "PUT",
    `/api/products/grades/grade/${owned.gradeId}`,
    gradeMutationBody("Z", 987654.25, 99)
  ).then(({ status, body }) => {
    expect(status, `${label} grade PUT status; body: ${responseText(body)}`).to.equal(
      expectedStatus
    );
    assertNoFixtureEcho(body, `${label} grade PUT denial`);
  });
}

function expectDeniedDelete(expectedStatus: 401 | 403, label: string) {
  return apiRequest("DELETE", `/api/products/grades/grade/${owned.gradeId}`).then(
    ({ status, body }) => {
      expect(status, `${label} grade DELETE status; body: ${responseText(body)}`).to.equal(
        expectedStatus
      );
      assertNoFixtureEcho(body, `${label} grade DELETE denial`);
    }
  );
}

function readUnchangedAfter(label: string) {
  return loginAs("admin").then(() =>
    readExactGrade(label, { grade: "A", price: 210000.25, discount: 0 })
  );
}

function runDeniedRole(role: "public" | "branchA", label: string) {
  return loginAs(role)
    .then(() => expectDeniedUpdate(403, label))
    .then(() => readUnchangedAfter(`${label} after denied PUT`))
    .then(() => loginAs(role))
    .then(() => expectDeniedDelete(403, label))
    .then(() => readUnchangedAfter(`${label} after denied DELETE`));
}

function cleanupFetch(
  win: Window,
  method: ApiMethod,
  url: string,
  body?: unknown
): Promise<CleanupResponse> {
  const init: RequestInit = {
    cache: "no-store",
    credentials: "include",
    method,
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "content-type": "application/json" };
  }

  return win
    .fetch(url, init)
    .then(async (response) => ({
      status: response.status,
      bodyText: await response.text(),
      transportError: null,
    }))
    .catch((error: unknown) => ({
      status: null,
      bodyText: "",
      transportError: error instanceof Error ? error.message : String(error),
    }));
}

function cleanupJson<T>(response: CleanupResponse): T | undefined {
  try {
    return JSON.parse(response.bodyText) as T;
  } catch {
    return undefined;
  }
}

function recordCleanupResponse(
  failures: string[],
  label: string,
  response: CleanupResponse,
  expectedStatus: number
) {
  if (response.transportError) failures.push(`${label}: ${response.transportError}`);
  else if (response.status !== expectedStatus) {
    failures.push(`${label}: expected HTTP ${expectedStatus}, received ${response.status}`);
  }
}

async function ensureAdminForCleanup(
  win: Window,
  credentials: { username: string; password: string },
  failures: string[]
) {
  const profileResponse = await cleanupFetch(win, "GET", "/api/auth/profile");
  const profile = cleanupJson<AuthProfile>(profileResponse);
  if (profileResponse.status === 200 && profile?.user?.role === "Admin") return true;

  const loginResponse = await cleanupFetch(win, "POST", "/api/auth/login", credentials);
  const loginBody = cleanupJson<{ role?: string }>(loginResponse);
  if (loginResponse.status !== 200 || loginBody?.role !== "Admin") {
    failures.push(`Admin cleanup login: expected HTTP 200/Admin, received ${loginResponse.status}`);
    return false;
  }

  const verifiedProfile = await cleanupFetch(win, "GET", "/api/auth/profile");
  const verifiedBody = cleanupJson<AuthProfile>(verifiedProfile);
  if (verifiedProfile.status !== 200 || verifiedBody?.user?.role !== "Admin") {
    failures.push(
      `Admin cleanup profile: expected HTTP 200/Admin, received ${verifiedProfile.status}`
    );
    return false;
  }
  return true;
}

async function recoverOwnedProduct(win: Window, failures: string[]) {
  const content = owned.content;
  if (!content) return { status: "absent" as const };

  const bySlug = await cleanupFetch(
    win,
    "GET",
    `/api/products/getProductBySlug/${encodeURIComponent(content.productSlug)}`
  );
  if (bySlug.transportError) {
    failures.push(`product identity recovery: ${bySlug.transportError}`);
    return { status: "unknown" as const };
  }

  if (bySlug.status === 200) {
    const product = cleanupJson<ProductBySlug>(bySlug);
    if (
      !product ||
      !Number.isSafeInteger(product.ProductId) ||
      product.ProductId <= 0 ||
      (owned.productId > 0 && product.ProductId !== owned.productId) ||
      product.productSlug !== content.productSlug ||
      product.Type !== content.productType ||
      product.Name !== content.productName
    ) {
      failures.push(
        "product identity recovery refused: unique slug did not match the exact fixture"
      );
      return { status: "unknown" as const };
    }
    owned.productId = product.ProductId;
    return { status: "present" as const, product };
  }

  if (bySlug.status !== 404) {
    failures.push(`product identity recovery: expected HTTP 200/404, received ${bySlug.status}`);
    return { status: "unknown" as const };
  }

  if (owned.productId === 0) return { status: "absent" as const };

  const list = await cleanupFetch(win, "GET", "/api/admin/products/all");
  const listBody = cleanupJson<{ data?: AdminProductRow[] }>(list);
  if (list.transportError || list.status !== 200 || !Array.isArray(listBody?.data)) {
    failures.push(
      `product ID recovery: expected Admin list HTTP 200, received ${list.transportError ?? list.status}`
    );
    return { status: "unknown" as const };
  }
  const exactIdRows = listBody.data.filter((row) => row.ProductId === owned.productId);
  if (exactIdRows.length === 0) return { status: "absent" as const };
  if (
    exactIdRows.length !== 1 ||
    exactIdRows[0].Name !== content.productName ||
    exactIdRows[0].Type !== content.productType
  ) {
    failures.push("product ID recovery refused: captured ID did not match exact test fields");
    return { status: "unknown" as const };
  }

  return {
    status: "present" as const,
    product: {
      ProductId: owned.productId,
      productSlug: content.productSlug,
      Type: content.productType,
      Name: content.productName,
    },
  };
}

async function cleanupOwnedGrade(win: Window, failures: string[]) {
  if (owned.productId <= 0) return true;
  const read = await cleanupFetch(win, "GET", gradeListUrl(owned.productId));
  const rows = cleanupJson<GradeRow[]>(read);
  if (read.transportError || read.status !== 200 || !Array.isArray(rows)) {
    failures.push(
      `grade cleanup read: expected HTTP 200 array, received ${read.transportError ?? read.status}`
    );
    return false;
  }

  if (rows.length === 0) return true;
  if (rows.length !== 1) {
    failures.push("grade cleanup refused: unexpected or multiple rows exist for the owned product");
    return false;
  }

  const grade = rows[0];
  const gradeTuple = {
    grade: grade.Grade,
    price: Number(grade.Price),
    discount: Number(grade.discount),
  };
  const testProducedTuples = [
    { grade: "A", price: 210000.25, discount: 0 },
    { grade: "B", price: 250000.75, discount: 5 },
    { grade: "Z", price: 987654.25, discount: 99 },
  ];
  const tupleWasProducedByTest = testProducedTuples.some(
    (tuple) =>
      gradeTuple.grade === tuple.grade &&
      gradeTuple.price === tuple.price &&
      gradeTuple.discount === tuple.discount
  );
  if (
    grade.ProductId !== owned.productId ||
    !Number.isSafeInteger(grade.ProductGradeId) ||
    grade.ProductGradeId <= 0 ||
    !tupleWasProducedByTest ||
    (owned.gradeId > 0 && grade.ProductGradeId !== owned.gradeId) ||
    (owned.gradeId === 0 &&
      (!owned.gradePostAttempted ||
        gradeTuple.grade !== "A" ||
        gradeTuple.price !== 210000.25 ||
        gradeTuple.discount !== 0))
  ) {
    failures.push("grade cleanup refused: exact test product/grade ownership was not proven");
    return false;
  }
  owned.gradeId = grade.ProductGradeId;

  const deletion = await cleanupFetch(
    win,
    "DELETE",
    `/api/products/grades/grade/${grade.ProductGradeId}`
  );
  recordCleanupResponse(failures, "exact grade cleanup", deletion, 200);

  const after = await cleanupFetch(win, "GET", gradeListUrl(owned.productId));
  const afterRows = cleanupJson<GradeRow[]>(after);
  const remainingGradeIds = Array.isArray(afterRows)
    ? afterRows.map((row) => row.ProductGradeId).join(", ") || "none"
    : "unavailable";
  if (
    after.transportError ||
    after.status !== 200 ||
    !Array.isArray(afterRows) ||
    afterRows.length !== 0
  ) {
    failures.push(
      `grade cleanup verification: expected an empty grade list; remaining count=${Array.isArray(afterRows) ? afterRows.length : "unknown"}, IDs=${remainingGradeIds}`
    );
    return false;
  }
  return true;
}

async function cleanupOwnedProduct(win: Window, product: ProductBySlug, failures: string[]) {
  const content = owned.content;
  if (!content) return true;
  const deletion = await cleanupFetch(win, "DELETE", `/api/admin/products/${product.ProductId}`);
  recordCleanupResponse(failures, "exact product cleanup", deletion, 200);
  const after = await cleanupFetch(
    win,
    "GET",
    `/api/products/getProductBySlug/${encodeURIComponent(content.productSlug)}`
  );
  if (after.transportError || after.status !== 404) {
    failures.push(
      `product cleanup verification: expected HTTP 404, received ${after.transportError ?? after.status}`
    );
    return false;
  }
  const productList = await cleanupFetch(win, "GET", "/api/admin/products/all");
  if (productList.transportError) {
    failures.push(`product cleanup ID verification: ${productList.transportError}`);
    return false;
  }
  if (productList.status === 404) return true;

  const listBody = cleanupJson<{ data?: AdminProductRow[] }>(productList);
  if (productList.status !== 200 || !Array.isArray(listBody?.data)) {
    failures.push(
      `product cleanup ID verification: expected Admin list HTTP 200/404, received ${productList.status}`
    );
    return false;
  }
  if (listBody.data.some((row) => row.ProductId === product.ProductId)) {
    failures.push("product cleanup ID verification: exact test ProductId remains in Admin list");
    return false;
  }
  return true;
}

async function cleanupOwnedCategory(win: Window, failures: string[]) {
  const content = owned.content;
  if (!content) return true;
  const read = await cleanupFetch(win, "GET", "/api/categories/getAll");
  const categories = cleanupJson<CategoryRow[]>(read);
  if (read.transportError || read.status !== 200 || !Array.isArray(categories)) {
    failures.push(
      `category cleanup read: expected HTTP 200 array, received ${read.transportError ?? read.status}`
    );
    return false;
  }

  const matches = categories.filter(
    (category) =>
      (owned.categoryId > 0 && category.CategoryID === owned.categoryId) ||
      (category.Slug === content.categorySlug && category.Name === content.categoryName)
  );
  if (matches.length === 0) {
    const orphanedSubcategory = categories.some((category) =>
      (category.Subcategories ?? []).some(
        (subcategory) =>
          (owned.subcategoryId > 0 &&
            Number(subcategory.CategoryContentId) === owned.subcategoryId) ||
          (subcategory.Slug === content.subcategorySlug &&
            subcategory.Name === content.subcategoryName)
      )
    );
    if (orphanedSubcategory) {
      failures.push(
        "category cleanup refused: owned subcategory remains without its exact category"
      );
      return false;
    }
    return true;
  }
  if (matches.length !== 1) {
    failures.push("category cleanup refused: owned category identity matched multiple rows");
    return false;
  }
  const category = matches[0];
  const categoryId = Number(category.CategoryID);
  const subcategories = category.Subcategories ?? [];
  if (
    !Number.isSafeInteger(categoryId) ||
    categoryId <= 0 ||
    (owned.categoryId > 0 && categoryId !== owned.categoryId) ||
    category.Slug !== content.categorySlug ||
    category.Name !== content.categoryName ||
    (subcategories.length !== 0 && subcategories.length !== 1)
  ) {
    failures.push(
      "category cleanup refused: exact category/subcategory ownership could not be proven"
    );
    return false;
  }
  owned.categoryId = categoryId;
  if (subcategories.length === 1) {
    const subcategory = subcategories[0];
    const subcategoryId = Number(subcategory.CategoryContentId);
    if (
      !Number.isSafeInteger(subcategoryId) ||
      subcategoryId <= 0 ||
      (owned.subcategoryId > 0 && subcategoryId !== owned.subcategoryId) ||
      Number(subcategory.CategoryID) !== categoryId ||
      subcategory.Slug !== content.subcategorySlug ||
      subcategory.Name !== content.subcategoryName
    ) {
      failures.push("category cleanup refused: exact subcategory identity could not be proven");
      return false;
    }
    owned.subcategoryId = subcategoryId;
  }

  const deletion = await cleanupFetch(win, "DELETE", "/api/categories/delete", {
    categoryId,
  });
  recordCleanupResponse(failures, "exact category cleanup", deletion, 200);
  const after = await cleanupFetch(win, "GET", "/api/categories/getAll");
  const categoriesAfter = cleanupJson<CategoryRow[]>(after);
  const subcategoryRemains = categoriesAfter?.some((row) =>
    (row.Subcategories ?? []).some(
      (subcategory) =>
        (owned.subcategoryId > 0 &&
          Number(subcategory.CategoryContentId) === owned.subcategoryId) ||
        (subcategory.Slug === content.subcategorySlug &&
          subcategory.Name === content.subcategoryName)
    )
  );
  if (
    after.transportError ||
    after.status !== 200 ||
    !Array.isArray(categoriesAfter) ||
    categoriesAfter.some(
      (row) => row.CategoryID === owned.categoryId || row.Slug === content.categorySlug
    ) ||
    subcategoryRemains
  ) {
    failures.push(
      "category cleanup verification: exact test category remains or could not be verified"
    );
    return false;
  }
  return true;
}

function cleanupTestFixtures(originalFailure: boolean) {
  if (!owned.content) return;
  const failures: string[] = [];
  const credentials = owned.adminCredentials;
  if (!credentials) {
    failures.push(
      "test-owned grade, product and category preserved because Admin credentials were not captured"
    );
  }

  const reportFailures = () => {
    if (failures.length === 0) return;
    const message = `Product grade authorization cleanup failed:\n${failures.join("\n")}`;
    if (!originalFailure) throw new Error(message);
    Cypress.log({ name: "cleanup", message, consoleProps: () => ({ failures }) });
  };

  if (!credentials) {
    reportFailures();
    return;
  }

  return cy.window({ log: false, timeout: 150_000 }).then({ timeout: 150_000 }, async (win) => {
    try {
      const isAdmin = await ensureAdminForCleanup(win, credentials, failures);
      if (!isAdmin) {
        failures.push(
          "test-owned grade, product and category preserved because Admin was not verified"
        );
      } else {
        const recoveredProduct = await recoverOwnedProduct(win, failures);
        let productAbsent = recoveredProduct.status === "absent";
        if (recoveredProduct.status === "present") {
          owned.productId = recoveredProduct.product.ProductId;
          const gradeAbsent = await cleanupOwnedGrade(win, failures);
          if (gradeAbsent) {
            productAbsent = await cleanupOwnedProduct(win, recoveredProduct.product, failures);
          } else {
            failures.push(
              "test-owned product and category preserved because grade absence was not verified"
            );
          }
        } else if (recoveredProduct.status === "unknown") {
          failures.push(
            "test-owned grade, product and category preserved because exact product recovery was not verified"
          );
        }

        if (productAbsent) {
          await cleanupOwnedCategory(win, failures);
        } else if (recoveredProduct.status === "present") {
          failures.push("test-owned category preserved because product absence was not verified");
        }
      }
    } catch (error) {
      failures.push(
        `cleanup workflow stopped safely: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    reportFailures();
  });
}

describe("product grade mutation authorization over Cypress HTTP", () => {
  beforeEach(() => {
    owned.categoryId = 0;
    owned.subcategoryId = 0;
    owned.productId = 0;
    owned.gradeId = 0;
    owned.gradePostAttempted = false;
    owned.adminCredentials = undefined;
    owned.content = undefined;
    cy.visit("/");
  });

  afterEach(function () {
    this.timeout(180_000);
    return cleanupTestFixtures(this.currentTest?.state === "failed");
  });

  it("denies Anonymous, Public and Branch grade mutations and persists exact Admin changes", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const content: TestContent = {
      suffix,
      categoryName: `e2e grade role category ${suffix}`,
      categorySlug: `e2e-grade-role-cat-${suffix}`,
      subcategoryName: `e2e grade role subcategory ${suffix}`,
      subcategorySlug: `e2e-grade-role-sub-${suffix}`,
      productName: `e2e grade role name ${suffix}`,
      productSlug: `e2e-grade-role-product-${suffix}`,
      productType: `e2e-grade-role-type-${suffix}`,
      productDescription: `e2e grade role description ${suffix}`,
    };
    owned.content = content;

    loginAs("admin")
      .then(() =>
        apiRequest<CategoryCreated>("POST", "/api/categories/createCategory", {
          type: "Category",
          data: {
            name: content.categoryName,
            slug: content.categorySlug,
            available: true,
            seoTitle: `Grade role ${suffix}`,
            seoDescription: `Unique grade role category ${suffix}`,
            seoKeywords: [`grade-role-${suffix}`],
          },
        })
      )
      .then(({ status, body }) => {
        if (Number.isSafeInteger(body.category?.CategoryID) && body.category.CategoryID > 0) {
          owned.categoryId = body.category.CategoryID;
        }
        expect(status, "Admin creates exact test category").to.equal(201);
        expect(body.category).to.include({
          Name: content.categoryName,
          Slug: content.categorySlug,
        });
        expect(owned.categoryId).to.be.greaterThan(0);
      })
      .then(() =>
        apiRequest<SubcategoryCreated>("POST", "/api/categories/createSubcategory", {
          type: "Subcategory",
          data: {
            name: content.subcategoryName,
            slug: content.subcategorySlug,
            available: true,
            parentCategoryId: owned.categoryId,
            seoTitle: `Grade role subcategory ${suffix}`,
            seoDescription: `Unique grade role subcategory ${suffix}`,
            seoKeywords: [`grade-role-sub-${suffix}`],
          },
        })
      )
      .then(({ status, body }) => {
        const subcategoryId = Number(body.subcategory?.CategoryContentId);
        if (Number.isSafeInteger(subcategoryId) && subcategoryId > 0) {
          owned.subcategoryId = subcategoryId;
        }
        expect(status, "Admin creates exact test subcategory").to.equal(200);
        expect(body.subcategory).to.include({
          CategoryID: owned.categoryId,
          Name: content.subcategoryName,
          Slug: content.subcategorySlug,
        });
        expect(owned.subcategoryId).to.be.greaterThan(0);
      })
      .then(() =>
        apiRequest<ProductCreated>(
          "POST",
          "/api/admin/products/createNewProduct",
          productBody(content)
        )
      )
      .then(({ status, body }) => {
        if (Number.isSafeInteger(body.ProductId) && body.ProductId > 0) {
          owned.productId = body.ProductId;
        }
        expect(status, `Admin creates exact product; body: ${responseText(body)}`).to.equal(201);
        expect(body).to.include({
          ProductId: owned.productId,
          Type: content.productType,
          Slug: content.productSlug,
          Name: content.productName,
        });
        expect(owned.productId).to.be.greaterThan(0);
      })
      .then(() => {
        owned.gradePostAttempted = true;
        return apiRequest<{ ProductGradeId: number }>("POST", "/api/products/grades", {
          productId: owned.productId,
          grade: "A",
          price: 210000.25,
          discount: 0,
        });
      })
      .then(({ status, body }) => {
        if (Number.isSafeInteger(body.ProductGradeId) && body.ProductGradeId > 0) {
          owned.gradeId = body.ProductGradeId;
        }
        expect(status, `Admin creates exact test grade; body: ${responseText(body)}`).to.equal(201);
        expect(owned.gradeId).to.be.greaterThan(0);
      })
      .then(() =>
        readExactGrade("initial Admin grade read", { grade: "A", price: 210000.25, discount: 0 })
      )
      .then(() => verifyAnonymousProfile().then(() => expectDeniedUpdate(401, "Anonymous")))
      .then(() => readUnchangedAfter("Anonymous after denied PUT"))
      .then(() => verifyAnonymousProfile().then(() => expectDeniedDelete(401, "Anonymous")))
      .then(() => readUnchangedAfter("Anonymous after denied DELETE"))
      .then(() => runDeniedRole("public", "Public"))
      .then(() => runDeniedRole("branchA", "Branch A"))
      .then(() =>
        loginAs("admin").then(() =>
          apiRequest<GradeRow>(
            "PUT",
            `/api/products/grades/grade/${owned.gradeId}`,
            gradeMutationBody("B", 250000.75, 5)
          ).then(({ status, body }) => {
            expect(status, `Admin grade PUT status; body: ${responseText(body)}`).to.equal(200);
            expect(body).to.include({
              ProductGradeId: owned.gradeId,
              ProductId: owned.productId,
              Grade: "B",
            });
            expect(Number(body.Price), "Admin grade PUT price").to.equal(250000.75);
            expect(Number(body.discount), "Admin grade PUT discount").to.equal(5);
          })
        )
      )
      .then(() =>
        readExactGrade("after Admin grade PUT", { grade: "B", price: 250000.75, discount: 5 })
      )
      .then(() =>
        apiRequest("DELETE", `/api/products/grades/grade/${owned.gradeId}`).then(
          ({ status, body }) => {
            expect(status, `Admin grade DELETE status; body: ${responseText(body)}`).to.equal(200);
          }
        )
      )
      .then(() =>
        apiRequest<GradeRow[]>("GET", gradeListUrl(owned.productId)).then(({ status, body }) => {
          expect(status, "post-Admin-delete grade list status").to.equal(200);
          expect(body, "post-Admin-delete grade list").to.be.an("array");
          expect(
            body.filter((row) => row.ProductGradeId === owned.gradeId),
            "exact Admin-deleted ProductGradeId is absent"
          ).to.have.length(0);
        })
      );
  });
});
