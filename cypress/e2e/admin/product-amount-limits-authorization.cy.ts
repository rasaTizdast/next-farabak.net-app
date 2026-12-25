export {};

type RoleKey = "admin" | "public" | "branchA";
type RoleName = "Admin" | "Public" | "Branch";
type ApiMethod = "GET" | "POST" | "PATCH" | "DELETE";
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
type ProductIdentity = {
  ProductId: number;
  Type: string;
  Name: string;
  productSlug: string;
};
type ProductAdminListRow = Pick<ProductIdentity, "ProductId" | "Type" | "Name"> & {
  Minimum_Amount: number | null;
  Maximum_Amount: number | null;
};
type ProductListResponse = { data: ProductAdminListRow[] };
type ProductBySlug = ProductIdentity & {
  Minimum_Amount: number | null;
  Maximum_Amount: number | null;
};
type CategoryListRow = {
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
  productCreateResponseText: string;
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
  productCreateResponseText: "",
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
    log: false,
  });
}

function responseText(body: unknown): string {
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
    expect(body.user?.role, `${expectedRole} live profile role`).to.equal(expectedRole);
  });
}

function loginAs(role: RoleKey) {
  const expectedRole = expectedRoles[role];
  return clearAuthentication()
    .then(() => cy.task<number>("admin:user-id", role, { log: false }))
    .then((userId) =>
      cy
        .task<string>("admin:user-role", role, { log: false })
        .then((seededRole) => {
          expect(seededRole, `${role} seeded database role`).to.equal(expectedRole);
          return cy.task<{ username: string; password: string }>("admin:credentials", role, {
            log: false,
          });
        })
        .then(({ username, password }) =>
          apiRequest<{ role: string }>("POST", "/api/auth/login", { username, password }).then(
            ({ status, body }) => {
              expect(status, `${role} login status`).to.equal(200);
              expect(body.role, `${role} login role`).to.equal(expectedRole);
              return verifyLiveProfile(userId, expectedRole);
            }
          )
        )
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
    SEO_Title: `Amount limit authorization ${content.suffix}`,
    SEO_Description: `Unique amount limit fixture ${content.suffix}`,
  };
}

function amountLimitsBody(minimumAmount: number, maximumAmount: number) {
  return { minimum_amount: minimumAmount, maximum_amount: maximumAmount };
}

function readExactProductFromAdminList(
  label: string,
  minimumAmount: number,
  maximumAmount: number
) {
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);

  return apiRequest<ProductListResponse>("GET", "/api/admin/products/all").then(
    ({ status, body }) => {
      expect(
        status,
        `${label} Admin product list status; response body: ${responseText(body)}; product create response: ${owned.productCreateResponseText}`
      ).to.equal(200);
      expect(
        body.data,
        `${label} Admin product list data; response body: ${responseText(body)}`
      ).to.be.an("array");
      const exactMatches = body.data.filter((row) => row.ProductId === owned.productId);
      expect(
        exactMatches,
        `${label} exact ProductId in Admin list; response body: ${responseText(body)}; product create response: ${owned.productCreateResponseText}`
      ).to.have.length(1);
      expect(exactMatches[0], `${label} exact Admin list product fields`).to.include({
        ProductId: owned.productId,
        Type: content!.productType,
        Name: content!.productName,
        Minimum_Amount: minimumAmount,
        Maximum_Amount: maximumAmount,
      });
      return apiRequest<ProductBySlug>(
        "GET",
        `/api/products/getProductBySlug/${encodeURIComponent(content!.productSlug)}`
      ).then(({ status: slugStatus, body: slugBody }) => {
        expect(
          slugStatus,
          `${label} exact slug identity read status; response body: ${responseText(slugBody)}; product create response: ${owned.productCreateResponseText}`
        ).to.equal(200);
        expect(slugBody, `${label} exact product slug identity and limits`).to.include({
          ProductId: owned.productId,
          productSlug: content!.productSlug,
          Type: content!.productType,
          Name: content!.productName,
          Minimum_Amount: minimumAmount,
          Maximum_Amount: maximumAmount,
        });
      });
    }
  );
}

function privateFixtureValues(): string[] {
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);
  return [
    content!.suffix,
    content!.categoryName,
    content!.categorySlug,
    content!.subcategoryName,
    content!.subcategorySlug,
    content!.productName,
    content!.productSlug,
    content!.productType,
    content!.productDescription,
  ];
}

function assertDenialDoesNotEchoFixture(body: unknown, label: string) {
  const bodyText = responseText(body);
  privateFixtureValues().forEach((value) => {
    expect(bodyText, `${label} does not echo ${value}`).not.to.include(value);
  });
  if (owned.productId > 0) {
    const exactId = new RegExp(`(^|[^0-9])${owned.productId}([^0-9]|$)`);
    expect(bodyText, `${label} does not echo exact product ID`).not.to.match(exactId);
  }
}

function expectDeniedPatch(
  expectedStatus: 401 | 403,
  label: string,
  body: { minimum_amount: number; maximum_amount: number }
) {
  return apiRequest("PATCH", `/api/admin/products/${owned.productId}/amount-limits`, body).then(
    ({ status, body: responseBody }) => {
      expect(
        status,
        `${label} amount-limits PATCH status; response body: ${responseText(responseBody)}`
      ).to.equal(expectedStatus);
      assertDenialDoesNotEchoFixture(responseBody, `${label} amount-limits denial`);
    }
  );
}

function runDeniedRole(
  role: RoleKey,
  roleLabel: string,
  attempted: { minimum_amount: number; maximum_amount: number }
) {
  return loginAs(role)
    .then(() => expectDeniedPatch(403, roleLabel, attempted))
    .then(() => loginAs("admin"))
    .then(() => readExactProductFromAdminList(`after ${roleLabel} denial`, 2, 9));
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
  acceptedStatus: number
) {
  if (response.transportError) failures.push(`${label}: ${response.transportError}`);
  else if (response.status !== acceptedStatus)
    failures.push(`${label}: expected HTTP ${acceptedStatus}, received ${response.status}`);
}

async function ensureAdminForCleanup(
  win: Window,
  credentials: { username: string; password: string },
  failures: string[]
): Promise<boolean> {
  const profileResponse = await cleanupFetch(win, "GET", "/api/auth/profile");
  const profile = cleanupJson<AuthProfile>(profileResponse);
  if (profileResponse.status === 200 && profile?.user?.role === "Admin") return true;
  if (profileResponse.transportError || profileResponse.status !== 200) {
    failures.push(
      `initial cleanup profile: expected HTTP 200, received ${profileResponse.transportError ?? profileResponse.status}`
    );
  }

  const loginResponse = await cleanupFetch(win, "POST", "/api/auth/login", credentials);
  const loginBody = cleanupJson<{ role?: string }>(loginResponse);
  if (loginResponse.status !== 200 || loginBody?.role !== "Admin") {
    failures.push(`Admin cleanup login: expected Admin HTTP 200, received ${loginResponse.status}`);
    return false;
  }

  const verifiedProfile = await cleanupFetch(win, "GET", "/api/auth/profile");
  const verifiedBody = cleanupJson<AuthProfile>(verifiedProfile);
  if (verifiedProfile.status !== 200 || verifiedBody?.user?.role !== "Admin") {
    failures.push(
      `Admin cleanup profile: expected Admin HTTP 200, received ${verifiedProfile.status}`
    );
    return false;
  }
  return true;
}

async function readCategoryList(win: Window, failures: string[], label: string) {
  const response = await cleanupFetch(win, "GET", "/api/categories/getAll");
  if (response.transportError || response.status !== 200) {
    failures.push(
      `${label}: expected HTTP 200, received ${response.transportError ?? response.status}`
    );
    return undefined;
  }
  const categories = cleanupJson<CategoryListRow[]>(response);
  if (!Array.isArray(categories)) {
    failures.push(`${label}: category list response was not a JSON array`);
    return undefined;
  }
  return categories;
}

function safePositiveId(value: number | string | null | undefined): number | undefined {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function isOwnedSubcategoryIdentity(
  subcategory: CategoryListRow["Subcategories"][number],
  content: TestContent
) {
  const subcategoryId = safePositiveId(subcategory.CategoryContentId);
  return (
    (owned.subcategoryId > 0 && subcategoryId === owned.subcategoryId) ||
    subcategory.Slug === content.subcategorySlug ||
    subcategory.Name === content.subcategoryName
  );
}

async function productListAbsence(
  win: Window,
  productId: number,
  content: TestContent,
  failures: string[],
  label: string
) {
  const response = await cleanupFetch(win, "GET", "/api/admin/products/all");
  if (response.transportError) {
    failures.push(`${label}: ${response.transportError}`);
    return false;
  }
  if (response.status === 404) return true;
  if (response.status !== 200) {
    failures.push(`${label}: expected HTTP 200 or 404, received ${response.status}`);
    return false;
  }
  const body = cleanupJson<ProductListResponse>(response);
  if (!Array.isArray(body?.data)) {
    failures.push(`${label}: Admin product list response did not contain a data array`);
    return false;
  }
  if (
    body.data.some(
      (row) =>
        row.ProductId === productId ||
        row.Type === content.productType ||
        row.Name === content.productName
    )
  ) {
    failures.push(`${label}: exact test product remains in the Admin product list`);
    return false;
  }
  return true;
}

async function verifyProductAbsence(
  win: Window,
  productId: number,
  content: TestContent,
  failures: string[],
  label: string
): Promise<boolean> {
  const slugResponse = await cleanupFetch(
    win,
    "GET",
    `/api/products/getProductBySlug/${encodeURIComponent(content.productSlug)}`
  );
  let slugAbsent = false;
  if (slugResponse.transportError || slugResponse.status !== 404) {
    failures.push(
      `${label} slug read: expected HTTP 404, received ${slugResponse.transportError ?? slugResponse.status}`
    );
  } else {
    slugAbsent = true;
  }

  const listAbsent = await productListAbsence(
    win,
    productId,
    content,
    failures,
    `${label} Admin list read`
  );
  return slugAbsent && listAbsent;
}

async function cleanupOwnedProduct(
  win: Window,
  failures: string[],
  content: TestContent
): Promise<boolean> {
  let productId = owned.productId;
  const initialRead = await cleanupFetch(
    win,
    "GET",
    `/api/products/getProductBySlug/${encodeURIComponent(content.productSlug)}`
  );

  if (initialRead.transportError) {
    failures.push(`product identity recovery: ${initialRead.transportError}`);
    return false;
  }
  if (initialRead.status === 404) {
    if (productId <= 0) {
      return productListAbsence(
        win,
        productId,
        content,
        failures,
        "preexisting product absence Admin list read"
      );
    }
    return verifyProductAbsence(win, productId, content, failures, "preexisting product absence");
  }
  if (initialRead.status !== 200) {
    failures.push(
      `product identity recovery: expected HTTP 200 or 404, received ${initialRead.status}`
    );
    return false;
  }

  const product = cleanupJson<ProductBySlug>(initialRead);
  const exactIdentity =
    product &&
    Number.isSafeInteger(product.ProductId) &&
    product.ProductId > 0 &&
    product.productSlug === content.productSlug &&
    product.Type === content.productType &&
    product.Name === content.productName;
  if (!exactIdentity || (productId > 0 && product!.ProductId !== productId)) {
    failures.push("product cleanup refused: exact slug, type, name, or ID could not be proven");
    return false;
  }

  productId = product!.ProductId;
  owned.productId = productId;
  const deletion = await cleanupFetch(win, "DELETE", `/api/admin/products/${productId}`);
  recordCleanupResponse(failures, "exact product cleanup", deletion, 200);

  return verifyProductAbsence(win, productId, content, failures, "post-cleanup product absence");
}

async function cleanupOwnedCategoryHierarchy(
  win: Window,
  failures: string[],
  content: TestContent
) {
  const categories = await readCategoryList(win, failures, "category identity read");
  if (!categories) return;

  const categoryMatches = categories.filter(
    (category) =>
      (owned.categoryId > 0 && safePositiveId(category.CategoryID) === owned.categoryId) ||
      category.Slug === content.categorySlug ||
      category.Name === content.categoryName
  );
  const subcategoryMatches = categories.flatMap((category) =>
    (category.Subcategories ?? [])
      .filter((subcategory) => isOwnedSubcategoryIdentity(subcategory, content))
      .map((subcategory) => ({ category, subcategory }))
  );

  if (categoryMatches.length === 0) {
    if (subcategoryMatches.length > 0) {
      failures.push(
        "category cleanup refused: owned subcategory exists without exact category ownership"
      );
      return;
    }
    return;
  }
  if (categoryMatches.length !== 1) {
    failures.push(
      "category cleanup refused: unique category slug and name did not identify one row"
    );
    return;
  }

  const category = categoryMatches[0];
  const categoryId = safePositiveId(category.CategoryID);
  if (
    category.Slug !== content.categorySlug ||
    category.Name !== content.categoryName ||
    categoryId === undefined ||
    (owned.categoryId > 0 && categoryId !== owned.categoryId)
  ) {
    failures.push("category cleanup refused: exact category slug, name, or ID could not be proven");
    return;
  }
  if (owned.categoryId === 0) owned.categoryId = categoryId;

  if (subcategoryMatches.length > 1) {
    failures.push(
      "category cleanup refused: captured subcategory ID or unique slug/name matched multiple rows"
    );
    return;
  }
  const matchedSubcategory = subcategoryMatches[0];
  if (matchedSubcategory && safePositiveId(matchedSubcategory.category.CategoryID) !== categoryId) {
    failures.push("category cleanup refused: owned subcategory belongs to a different category");
    return;
  }

  const categorySubcategories = category.Subcategories ?? [];
  const fixtureSubcategories = categorySubcategories.filter((subcategory) =>
    isOwnedSubcategoryIdentity(subcategory, content)
  );
  if (fixtureSubcategories.length > 1) {
    failures.push(
      "category cleanup refused: owned subcategory identity matched multiple child rows"
    );
    return;
  }
  if (
    categorySubcategories.some((subcategory) => !isOwnedSubcategoryIdentity(subcategory, content))
  ) {
    failures.push(
      "category cleanup refused: hierarchy contains a subcategory outside the exact test fixture"
    );
    return;
  }

  if (fixtureSubcategories.length === 1) {
    const subcategory = fixtureSubcategories[0];
    const subcategoryId = safePositiveId(subcategory.CategoryContentId);
    const subcategoryParentId = safePositiveId(subcategory.CategoryID);
    if (
      subcategory.Slug !== content.subcategorySlug ||
      subcategory.Name !== content.subcategoryName ||
      subcategoryId === undefined ||
      subcategoryParentId !== categoryId ||
      (owned.subcategoryId > 0 && subcategoryId !== owned.subcategoryId)
    ) {
      failures.push(
        "category cleanup refused: exact subcategory slug, name, parent, or ID could not be proven"
      );
      return;
    }
    if (owned.subcategoryId === 0) owned.subcategoryId = subcategoryId;
  }

  const deletion = await cleanupFetch(win, "DELETE", "/api/categories/delete", {
    categoryId,
  });
  recordCleanupResponse(failures, "exact category hierarchy cleanup", deletion, 200);

  const categoriesAfterDelete = await readCategoryList(
    win,
    failures,
    "category hierarchy absence verification"
  );
  const categoryRemains = categoriesAfterDelete?.some(
    (row) =>
      (owned.categoryId > 0 && safePositiveId(row.CategoryID) === owned.categoryId) ||
      row.Slug === content.categorySlug ||
      row.Name === content.categoryName
  );
  const subcategoryRemains = categoriesAfterDelete?.some((row) =>
    row.Subcategories?.some((subcategory) => isOwnedSubcategoryIdentity(subcategory, content))
  );
  if (categoryRemains || subcategoryRemains) {
    failures.push("category cleanup: exact test category hierarchy remains after deletion");
  }
}

function cleanupTestFixtures() {
  const content = owned.content;
  if (!content) return;
  const failures: string[] = [];

  return cy
    .task<{ username: string; password: string }>("admin:credentials", "admin", { log: false })
    .then((credentials) =>
      cy.window({ log: false }).then({ timeout: 45_000 }, async (win) => {
        const isAdmin = await ensureAdminForCleanup(win, credentials, failures);
        let productAbsent = false;
        if (isAdmin) productAbsent = await cleanupOwnedProduct(win, failures, content);
        else
          failures.push(
            "test product and category hierarchy preserved because Admin could not be verified"
          );

        if (isAdmin && productAbsent) {
          await cleanupOwnedCategoryHierarchy(win, failures, content);
        } else if (isAdmin) {
          failures.push("test category hierarchy preserved because product absence was not proven");
        }

        if (failures.length > 0) {
          throw new Error(
            `Product amount-limits authorization cleanup failed:\n${failures.join("\n")}`
          );
        }
      })
    );
}

describe("product amount-limits role authorization over same-origin HTTP", () => {
  beforeEach(() => {
    owned.categoryId = 0;
    owned.subcategoryId = 0;
    owned.productId = 0;
    owned.productCreateResponseText = "";
    owned.content = undefined;
    cy.visit("/");
  });

  afterEach(() => cleanupTestFixtures());

  it("allows only Admin to change exact product minimum and maximum quantities", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const content: TestContent = {
      suffix,
      categoryName: `e2e amount role category ${suffix}`,
      categorySlug: `e2e-amount-role-cat-${suffix}`,
      subcategoryName: `e2e amount role subcategory ${suffix}`,
      subcategorySlug: `e2e-amount-role-sub-${suffix}`,
      productName: `e2e amount role name ${suffix}`,
      productSlug: `e2e-amount-role-product-${suffix}`,
      productType: `e2e amount role type ${suffix}`,
      productDescription: `e2e amount role description ${suffix}`,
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
            seoTitle: `Amount role category ${suffix}`,
            seoDescription: `Unique amount role category ${suffix}`,
            seoKeywords: [`amount-role-${suffix}`],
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
            seoTitle: `Amount role subcategory ${suffix}`,
            seoDescription: `Unique amount role subcategory ${suffix}`,
            seoKeywords: [`amount-role-sub-${suffix}`],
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
        owned.productCreateResponseText = responseText(body);
        expect(
          status,
          `Admin creates exact test product; response body: ${responseText(body)}`
        ).to.equal(201);
        expect(body).to.include({
          ProductId: owned.productId,
          Type: content.productType,
          Slug: content.productSlug,
          Name: content.productName,
        });
        expect(owned.productId).to.be.greaterThan(0);
      })
      .then(() =>
        apiRequest(
          "PATCH",
          `/api/admin/products/${owned.productId}/amount-limits`,
          amountLimitsBody(2, 9)
        )
      )
      .then(({ status, body }) => {
        expect(
          status,
          `Admin sets exact initial 2/9 limits; response body: ${responseText(body)}`
        ).to.equal(200);
      })
      .then(() => readExactProductFromAdminList("initial Admin read", 2, 9))
      .then(() =>
        verifyAnonymousProfile().then(() =>
          expectDeniedPatch(401, "anonymous", amountLimitsBody(11, 15))
        )
      )
      .then(() => loginAs("admin"))
      .then(() => readExactProductFromAdminList("after anonymous denial", 2, 9))
      .then(() => runDeniedRole("public", "Public", amountLimitsBody(13, 17)))
      .then(() => runDeniedRole("branchA", "Branch A", amountLimitsBody(14, 18)))
      .then(() => loginAs("admin"))
      .then(() =>
        apiRequest(
          "PATCH",
          `/api/admin/products/${owned.productId}/amount-limits`,
          amountLimitsBody(4, 12)
        ).then(({ status, body }) => {
          expect(
            status,
            `Admin amount-limits PATCH status; response body: ${responseText(body)}`
          ).to.equal(200);
        })
      )
      .then(() => readExactProductFromAdminList("final Admin read", 4, 12));
  });
});
