export {};

type RoleKey = "admin" | "public" | "branchA";
type RoleName = "Admin" | "Public" | "Branch";
type ApiMethod = "GET" | "POST" | "PUT" | "DELETE";
type CleanupMethod = "GET" | "POST" | "DELETE";
type AuthProfile = { user: { userId: number; role: string } | null };
type ApiResponse<T> = Cypress.Response<T>;
type CategoryCreated = { category: { CategoryID: number; Name: string; Slug: string } };
type SubcategoryCreated = {
  subcategory: { CategoryContentId: number; CategoryID: number; Name: string; Slug: string };
};
type ProductCreated = { ProductId: number; Type: string; Slug: string; Name: string };
type ProductBySlug = {
  ProductId: number;
  Type: string;
  productSlug: string;
  Name: string;
};
type ProductSpecRead = { ProductSpecsId: number; Title: string; Description: string };
type ProductFaqRead = { FAQsId: number; Title: string; Description: string };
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
type TestContent = {
  categoryName: string;
  categorySlug: string;
  subcategoryName: string;
  subcategorySlug: string;
  productName: string;
  productSlug: string;
  productType: string;
  productDescription: string;
  specName: string;
  initialSpecTitle: string;
  initialSpecDescription: string;
  replacementSpecTitle: string;
  replacementSpecDescription: string;
  initialFaqQuestion: string;
  initialFaqAnswer: string;
  replacementFaqQuestion: string;
  replacementFaqAnswer: string;
};
type OwnedFixtures = {
  categoryId: number;
  subcategoryId: number;
  productId: number;
  initialSpecId: number;
  initialFaqId: number;
  content: TestContent | undefined;
};
type CleanupResponse = {
  status: number | null;
  bodyText: string;
  transportError: string | null;
};
type ProductContentRead = {
  specs: ApiResponse<ProductSpecRead[]>;
  faqs: ApiResponse<ProductFaqRead[]>;
};

const owned: OwnedFixtures = {
  categoryId: 0,
  subcategoryId: 0,
  productId: 0,
  initialSpecId: 0,
  initialFaqId: 0,
  content: undefined,
};

const expectedRoles: Record<RoleKey, RoleName> = {
  admin: "Admin",
  public: "Public",
  branchA: "Branch",
};

function apiRequest<T = unknown>(
  method: ApiMethod,
  url: string,
  body?: unknown
): Cypress.Chainable<ApiResponse<T>> {
  return cy.request<T>({
    method,
    url,
    ...(body === undefined ? {} : { body }),
    failOnStatusCode: false,
    retryOnNetworkFailure: false,
    log: false,
  });
}

function verifyLiveProfile(expectedUserId: number, expectedRole: RoleName) {
  return apiRequest<AuthProfile>("GET", "/api/auth/profile").then(({ status, body }) => {
    expect(status, "live profile status").to.equal(200);
    expect(body.user, "live profile user").not.to.equal(null);
    expect(body.user?.userId, "live profile seeded user ID").to.equal(expectedUserId);
    expect(body.user?.role, "live profile seeded role").to.equal(expectedRole);
  });
}

function loginAs(role: RoleKey) {
  const expectedRole = expectedRoles[role];
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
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
              expect(body.role, `${role} login response role`).to.equal(expectedRole);
              return verifyLiveProfile(userId, expectedRole);
            }
          )
        )
    );
}

function verifyLiveProfileTask(role: RoleKey, expectedRole: RoleName) {
  return cy
    .task<number>("admin:user-id", role, { log: false })
    .then((userId) => verifyLiveProfile(userId, expectedRole));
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
    SEO_Title: `Product edit authorization ${content.productSlug.slice(-12)}`,
    SEO_Description: `Unique test product ${content.productSlug}`,
  };
}

function initialSpecPayload(content: TestContent) {
  return [
    {
      Name: content.specName,
      Title: content.initialSpecTitle,
      Description: content.initialSpecDescription,
      ProductId: owned.productId,
      Available: true,
    },
  ];
}

function replacementSpecPayload(content: TestContent) {
  return {
    productId: owned.productId,
    specs: [
      {
        ProductSpecsId: owned.initialSpecId,
        Title: content.replacementSpecTitle,
        Description: content.replacementSpecDescription,
      },
    ],
  };
}

function initialFaqPayload(content: TestContent) {
  return [
    {
      Title: content.initialFaqQuestion,
      Description: content.initialFaqAnswer,
      ProductId: owned.productId,
      Available: true,
    },
  ];
}

function replacementFaqPayload(content: TestContent) {
  return [
    {
      question: content.replacementFaqQuestion,
      answer: content.replacementFaqAnswer,
    },
  ];
}

function replacementValues(content: TestContent) {
  return [
    content.replacementSpecTitle,
    content.replacementSpecDescription,
    content.replacementFaqQuestion,
    content.replacementFaqAnswer,
  ];
}

function captureAssertion(failures: string[], label: string, assertion: () => void) {
  try {
    assertion();
  } catch (error) {
    failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function appendNoReplacementEchoFailures(body: unknown, label: string, failures: string[]) {
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);
  const responseText = typeof body === "string" ? body : JSON.stringify(body ?? "");
  replacementValues(content!).forEach((value) => {
    captureAssertion(failures, `${label} does not echo ${value}`, () => {
      expect(responseText).not.to.include(value);
    });
  });
}

function readProductContent(): Cypress.Chainable<ProductContentRead> {
  return apiRequest<ProductSpecRead[]>("GET", `/api/specs/${owned.productId}`).then((specs) =>
    apiRequest<ProductFaqRead[]>("GET", `/api/faqs/product/${owned.productId}`).then((faqs) => ({
      specs,
      faqs,
    }))
  );
}

function appendOriginalContentFailures(
  reads: ProductContentRead,
  label: string,
  failures: string[]
) {
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);
  const testContent = content!;

  captureAssertion(failures, `${label} independent specification read status`, () => {
    expect(reads.specs.status).to.equal(200);
  });
  captureAssertion(failures, `${label} retains exactly the original specification`, () => {
    expect(reads.specs.body).to.deep.equal([
      {
        ProductSpecsId: owned.initialSpecId,
        Title: testContent.initialSpecTitle,
        Description: testContent.initialSpecDescription,
      },
    ]);
  });
  const serializedSpecs = JSON.stringify(reads.specs.body);
  replacementValues(testContent).forEach((value) => {
    captureAssertion(failures, `${label} specifications exclude ${value}`, () => {
      expect(serializedSpecs).not.to.include(value);
    });
  });

  captureAssertion(failures, `${label} independent FAQ read status`, () => {
    expect(reads.faqs.status).to.equal(200);
  });
  captureAssertion(failures, `${label} retains exactly the original FAQ`, () => {
    expect(reads.faqs.body).to.deep.equal([
      {
        FAQsId: owned.initialFaqId,
        Title: testContent.initialFaqQuestion,
        Description: testContent.initialFaqAnswer,
      },
    ]);
  });
  const serializedFaqs = JSON.stringify(reads.faqs.body);
  replacementValues(testContent).forEach((value) => {
    captureAssertion(failures, `${label} FAQs exclude ${value}`, () => {
      expect(serializedFaqs).not.to.include(value);
    });
  });
}

function assertDeniedUpdateAndUnchanged(
  roleLabel: string,
  expectedStatus: 401 | 403,
  method: "POST" | "PUT",
  url: string,
  body: unknown,
  operationLabel: string
) {
  return apiRequest(method, url, body).then((response) =>
    readProductContent().then((reads) => {
      const failures: string[] = [];
      captureAssertion(failures, `${roleLabel} ${operationLabel} status`, () => {
        expect(response.status).to.equal(expectedStatus);
      });
      appendNoReplacementEchoFailures(
        response.body,
        `${roleLabel} ${operationLabel} denial`,
        failures
      );
      appendOriginalContentFailures(
        reads,
        `after ${roleLabel} ${operationLabel} attempt`,
        failures
      );
      if (failures.length > 0) throw new Error(failures.join("\n"));
    })
  );
}

function assertInitialContent() {
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);
  const testContent = content!;

  return apiRequest<ProductSpecRead[]>("GET", `/api/specs/${owned.productId}`)
    .then(({ status, body }) => {
      expect(status, "initial specification read status").to.equal(200);
      expect(body, "one initial specification was created").to.have.length(1);
      expect(body[0]).to.include({
        Title: testContent.initialSpecTitle,
        Description: testContent.initialSpecDescription,
      });
      expect(body[0].ProductSpecsId, "initial specification ID")
        .to.be.a("number")
        .and.greaterThan(0);
      owned.initialSpecId = body[0].ProductSpecsId;
    })
    .then(() =>
      apiRequest<ProductFaqRead[]>("GET", `/api/faqs/product/${owned.productId}`).then(
        ({ status, body }) => {
          expect(status, "initial FAQ read status").to.equal(200);
          expect(body, "one initial FAQ was created").to.have.length(1);
          expect(body[0]).to.include({
            Title: testContent.initialFaqQuestion,
            Description: testContent.initialFaqAnswer,
          });
          expect(body[0].FAQsId, "initial FAQ ID").to.be.a("number").and.greaterThan(0);
          owned.initialFaqId = body[0].FAQsId;
        }
      )
    );
}

function assertReplacementPublicReads() {
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);
  const testContent = content!;

  return apiRequest<ProductSpecRead[]>("GET", `/api/specs/${owned.productId}`)
    .then(({ status, body }) => {
      expect(status, "Public specification read status").to.equal(200);
      expect(body, "Public sees only the replacement specification").to.deep.equal([
        {
          ProductSpecsId: owned.initialSpecId,
          Title: testContent.replacementSpecTitle,
          Description: testContent.replacementSpecDescription,
        },
      ]);
      expect(JSON.stringify(body)).not.to.include(testContent.initialSpecTitle);
      expect(JSON.stringify(body)).not.to.include(testContent.initialSpecDescription);
    })
    .then(() =>
      apiRequest<ProductFaqRead[]>("GET", `/api/faqs/product/${owned.productId}`).then(
        ({ status, body }) => {
          expect(status, "Public FAQ read status").to.equal(200);
          expect(body, "Public sees only the replacement FAQ").to.have.length(1);
          expect(body[0]).to.include({
            Title: testContent.replacementFaqQuestion,
            Description: testContent.replacementFaqAnswer,
          });
          expect(JSON.stringify(body)).not.to.include(testContent.initialFaqQuestion);
          expect(JSON.stringify(body)).not.to.include(testContent.initialFaqAnswer);
        }
      )
    );
}

function cleanupFetch(
  win: Window,
  method: CleanupMethod,
  url: string,
  body?: unknown
): Promise<CleanupResponse> {
  const init: RequestInit = {
    cache: "no-store",
    credentials: "include",
    method,
    redirect: "error",
    signal: AbortSignal.timeout(4_000),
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

async function readCategoryList(
  win: Window,
  failures: string[],
  label: string
): Promise<CategoryListRow[] | undefined> {
  const result = await cleanupFetch(win, "GET", "/api/categories/getAll");
  if (result.transportError || result.status !== 200) {
    failures.push(
      `${label}: expected HTTP 200, received ${result.transportError ?? result.status}`
    );
    return undefined;
  }
  const categories = cleanupJson<CategoryListRow[]>(result);
  if (!Array.isArray(categories)) {
    failures.push(`${label}: category list response was not a JSON array`);
    return undefined;
  }
  return categories;
}

function matchesOwnedProduct(product: ProductBySlug, content: TestContent) {
  return (
    Number.isSafeInteger(product.ProductId) &&
    product.ProductId > 0 &&
    product.productSlug === content.productSlug &&
    product.Type === content.productType &&
    product.Name === content.productName
  );
}

async function verifyDeletedProductChildren(win: Window, productId: number, failures: string[]) {
  const reads = await Promise.all([
    cleanupFetch(win, "GET", `/api/specs/${productId}`),
    cleanupFetch(win, "GET", `/api/productOverview/getProductOverview/${productId}`),
    cleanupFetch(win, "GET", `/api/faqs/product/${productId}`),
  ]);
  const [specsResponse, overviewResponse, faqsResponse] = reads;
  const specs = cleanupJson<ProductSpecRead[]>(specsResponse);
  if (specsResponse.transportError || specsResponse.status !== 200 || !Array.isArray(specs)) {
    failures.push(
      `post-cleanup specifications read: expected HTTP 200 JSON array, received ${specsResponse.transportError ?? specsResponse.status}`
    );
  } else if (specs.length > 0) {
    failures.push("post-cleanup specifications read: product specifications remain");
  }

  if (overviewResponse.transportError || overviewResponse.status !== 404) {
    failures.push(
      `post-cleanup overview read: expected HTTP 404, received ${overviewResponse.transportError ?? overviewResponse.status}`
    );
  }

  const faqs = cleanupJson<ProductFaqRead[]>(faqsResponse);
  if (faqsResponse.transportError || faqsResponse.status !== 200 || !Array.isArray(faqs)) {
    failures.push(
      `post-cleanup FAQ read: expected HTTP 200 JSON array, received ${faqsResponse.transportError ?? faqsResponse.status}`
    );
  } else if (faqs.length > 0) {
    failures.push("post-cleanup FAQ read: product FAQs remain");
  }
}

async function removeOwnedCategoryHierarchy(win: Window, failures: string[]) {
  const content = owned.content;
  if (!content) return;

  const categories = await readCategoryList(win, failures, "category identity read");
  if (!categories) return;
  const slugMatches = categories.filter((row) => row.Slug === content.categorySlug);
  if (slugMatches.length === 0) return;
  if (slugMatches.length !== 1) {
    failures.push("category cleanup refused: unique category slug did not identify one row");
    return;
  }

  const category = slugMatches[0];
  if (
    category.Name !== content.categoryName ||
    !Number.isSafeInteger(category.CategoryID) ||
    category.CategoryID <= 0 ||
    (owned.categoryId > 0 && category.CategoryID !== owned.categoryId)
  ) {
    failures.push("category cleanup refused: exact category name, slug, or ID could not be proven");
    return;
  }

  const subcategories = category.Subcategories ?? [];
  if (subcategories.length > 1) {
    failures.push(
      "category cleanup refused: hierarchy contains subcategories not owned by this test"
    );
    return;
  }
  if (subcategories.length === 1) {
    const subcategory = subcategories[0];
    const subcategoryId = Number(subcategory.CategoryContentId);
    if (
      subcategory.Name !== content.subcategoryName ||
      subcategory.Slug !== content.subcategorySlug ||
      !Number.isSafeInteger(subcategoryId) ||
      subcategoryId <= 0 ||
      (owned.subcategoryId > 0 && subcategoryId !== owned.subcategoryId)
    ) {
      failures.push(
        "category cleanup refused: exact subcategory name, slug, or ID could not be proven"
      );
      return;
    }
  }

  const deletion = await cleanupFetch(win, "DELETE", "/api/categories/delete", {
    categoryId: category.CategoryID,
  });
  recordCleanupResponse(failures, "exact category hierarchy cleanup", deletion, 200);

  const categoriesAfterDelete = await readCategoryList(
    win,
    failures,
    "category hierarchy absence verification"
  );
  if (
    categoriesAfterDelete?.some(
      (row) =>
        row.Slug === content.categorySlug ||
        row.Subcategories?.some((subcategory) => subcategory.Slug === content.subcategorySlug)
    )
  ) {
    failures.push("category cleanup: exact test category hierarchy remains after deletion");
  }
}

async function cleanupOwnedProduct(win: Window, failures: string[]) {
  const content = owned.content;
  if (!content) return;

  let productId = owned.productId;
  let productAbsent = false;
  const initialRead = await cleanupFetch(
    win,
    "GET",
    `/api/products/getProductBySlug/${encodeURIComponent(content.productSlug)}`
  );

  if (initialRead.transportError) {
    failures.push(`product identity recovery: ${initialRead.transportError}`);
  } else if (initialRead.status === 404) {
    productAbsent = true;
  } else if (initialRead.status !== 200) {
    failures.push(
      `product identity recovery: expected HTTP 200 or 404, received ${initialRead.status}`
    );
  } else {
    const product = cleanupJson<ProductBySlug>(initialRead);
    if (!product || !matchesOwnedProduct(product, content)) {
      failures.push("product cleanup refused: exact slug, type, name, or ID could not be proven");
    } else if (productId > 0 && product.ProductId !== productId) {
      failures.push("product cleanup refused: exact product ID did not match the captured ID");
    } else {
      productId = product.ProductId;
      owned.productId = productId;
      const deletion = await cleanupFetch(win, "DELETE", `/api/admin/products/${productId}`);
      recordCleanupResponse(failures, "exact product cleanup", deletion, 200);

      const productAfterDelete = await cleanupFetch(
        win,
        "GET",
        `/api/products/getProductBySlug/${encodeURIComponent(content.productSlug)}`
      );
      if (productAfterDelete.transportError || productAfterDelete.status !== 404) {
        failures.push(
          `product absence verification: expected HTTP 404, received ${productAfterDelete.transportError ?? productAfterDelete.status}`
        );
      } else {
        productAbsent = true;
      }
    }
  }

  if (productId > 0) await verifyDeletedProductChildren(win, productId, failures);
  if (productAbsent) await removeOwnedCategoryHierarchy(win, failures);
  else failures.push("test category hierarchy preserved because product absence was not proven");
}

function cleanupTestFixtures() {
  if (!owned.content) return;
  const failures: string[] = [];

  return cy
    .task<{ username: string; password: string }>("admin:credentials", "admin", { log: false })
    .then((credentials) =>
      cy.window({ log: false }).then({ timeout: 45_000 }, async (win) => {
        const isAdmin = await ensureAdminForCleanup(win, credentials, failures);
        if (isAdmin) await cleanupOwnedProduct(win, failures);
        else
          failures.push(
            "test product and category hierarchy preserved because Admin could not be verified"
          );

        if (failures.length > 0) {
          throw new Error(`Product edit authorization cleanup failed:\n${failures.join("\n")}`);
        }
      })
    );
}

describe("product specification and FAQ edit authorization", () => {
  beforeEach(() => {
    owned.categoryId = 0;
    owned.subcategoryId = 0;
    owned.productId = 0;
    owned.initialSpecId = 0;
    owned.initialFaqId = 0;
    owned.content = undefined;
    cy.visit("/");
  });

  afterEach(() => cleanupTestFixtures());

  it("denies non-Admins specification and FAQ edits while preserving exact content", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const content: TestContent = {
      categoryName: `e2e product edit auth category ${suffix}`,
      categorySlug: `e2e-prod-edit-auth-cat-${suffix}`,
      subcategoryName: `e2e product edit auth subcategory ${suffix}`,
      subcategorySlug: `e2e-prod-edit-auth-sub-${suffix}`,
      productName: `e2e product edit auth name ${suffix}`,
      productSlug: `e2e-prod-edit-auth-product-${suffix}`,
      productType: `e2e product edit auth type ${suffix}`,
      productDescription: `e2e product edit auth description ${suffix}`,
      specName: `e2e product edit auth spec name ${suffix}`,
      initialSpecTitle: `e2e product edit auth original spec title ${suffix}`,
      initialSpecDescription: `e2e product edit auth original spec description ${suffix}`,
      replacementSpecTitle: `e2e product edit auth replacement spec title ${suffix}`,
      replacementSpecDescription: `e2e product edit auth replacement spec description ${suffix}`,
      initialFaqQuestion: `e2e product edit auth original FAQ question ${suffix}`,
      initialFaqAnswer: `e2e product edit auth original FAQ answer ${suffix}`,
      replacementFaqQuestion: `e2e product edit auth replacement FAQ question ${suffix}`,
      replacementFaqAnswer: `e2e product edit auth replacement FAQ answer ${suffix}`,
    };
    owned.content = content;

    loginAs("admin")
      .then(() =>
        apiRequest<ProductBySlug>(
          "GET",
          `/api/products/getProductBySlug/${encodeURIComponent(content.productSlug)}`
        ).then(({ status }) => {
          expect(status, "unique test product slug is not already in use").to.equal(404);
        })
      )
      .then(() => apiRequest<CategoryListRow[]>("GET", "/api/categories/getAll"))
      .then(({ status, body }) => {
        expect(status, "category preflight status").to.equal(200);
        expect(body, "category preflight list").to.be.an("array");
        expect(
          body.some(
            (row) =>
              row.Slug === content.categorySlug ||
              row.Subcategories?.some((subcategory) => subcategory.Slug === content.subcategorySlug)
          ),
          "unique category hierarchy slugs are not already in use"
        ).to.equal(false);
      })
      .then(() =>
        apiRequest<CategoryCreated>("POST", "/api/categories/createCategory", {
          type: "Category",
          data: {
            name: content.categoryName,
            slug: content.categorySlug,
            available: true,
            seoTitle: `Product edit authorization ${suffix}`,
            seoDescription: `Product edit authorization category ${suffix}`,
            seoKeywords: [`product-edit-auth-${suffix}`],
          },
        })
      )
      .then(({ status, body }) => {
        if (Number.isSafeInteger(body.category?.CategoryID) && body.category.CategoryID > 0) {
          owned.categoryId = body.category.CategoryID;
        }
        expect(status, "Admin creates the uniquely identified test category").to.equal(201);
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
            seoTitle: `Product edit authorization ${suffix}`,
            seoDescription: `Product edit authorization subcategory ${suffix}`,
            seoKeywords: [`product-edit-auth-sub-${suffix}`],
          },
        })
      )
      .then(({ status, body }) => {
        if (
          Number.isSafeInteger(body.subcategory?.CategoryContentId) &&
          Number(body.subcategory.CategoryContentId) > 0
        ) {
          owned.subcategoryId = Number(body.subcategory.CategoryContentId);
        }
        expect(status, "Admin creates the uniquely identified test subcategory").to.equal(200);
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
        expect(
          status,
          `Admin creates the uniquely identified test product; response body: ${JSON.stringify(body)}`
        ).to.equal(201);
        expect(body).to.include({
          ProductId: owned.productId,
          Type: content.productType,
          Slug: content.productSlug,
          Name: content.productName,
        });
        expect(owned.productId).to.be.greaterThan(0);
      })
      .then(() => verifyLiveProfileTask("admin", "Admin"))
      .then(() =>
        apiRequest("POST", "/api/specs", initialSpecPayload(content)).then(({ status, body }) => {
          expect(status, "Admin creates the one initial specification").to.equal(200);
          expect(body).to.include({ createdRecords: 1 });
        })
      )
      .then(() =>
        apiRequest("POST", "/api/faqs", initialFaqPayload(content)).then(({ status, body }) => {
          expect(status, "Admin creates the one initial FAQ").to.equal(200);
          expect(body).to.include({ createdRecords: 1 });
        })
      )
      .then(() => assertInitialContent())
      .then(() => cy.clearCookies({ log: false }))
      .then(() => cy.clearLocalStorage({ log: false }))
      .then(() => apiRequest<AuthProfile>("GET", "/api/auth/profile"))
      .then(({ status, body }) => {
        expect(status, "anonymous profile status").to.equal(200);
        expect(body.user, "anonymous profile identity").to.equal(null);
      })
      .then(() =>
        assertDeniedUpdateAndUnchanged(
          "anonymous",
          401,
          "POST",
          "/api/specs/update",
          replacementSpecPayload(content),
          "specification update"
        )
      )
      .then(() =>
        assertDeniedUpdateAndUnchanged(
          "anonymous",
          401,
          "PUT",
          `/api/faqs/product/${owned.productId}`,
          replacementFaqPayload(content),
          "FAQ replacement"
        )
      )
      .then(() => loginAs("public"))
      .then(() =>
        assertDeniedUpdateAndUnchanged(
          "Public",
          403,
          "POST",
          "/api/specs/update",
          replacementSpecPayload(content),
          "specification update"
        )
      )
      .then(() =>
        assertDeniedUpdateAndUnchanged(
          "Public",
          403,
          "PUT",
          `/api/faqs/product/${owned.productId}`,
          replacementFaqPayload(content),
          "FAQ replacement"
        )
      )
      .then(() => loginAs("branchA"))
      .then(() =>
        assertDeniedUpdateAndUnchanged(
          "Branch A",
          403,
          "POST",
          "/api/specs/update",
          replacementSpecPayload(content),
          "specification update"
        )
      )
      .then(() =>
        assertDeniedUpdateAndUnchanged(
          "Branch A",
          403,
          "PUT",
          `/api/faqs/product/${owned.productId}`,
          replacementFaqPayload(content),
          "FAQ replacement"
        )
      )
      .then(() => loginAs("admin"))
      .then(() =>
        apiRequest("POST", "/api/specs/update", replacementSpecPayload(content)).then(
          ({ status, body }) => {
            expect(status, "Admin updates the exact existing specification").to.equal(200);
            expect(body).to.include({ message: "Specs updated successfully" });
          }
        )
      )
      .then(() =>
        apiRequest(
          "PUT",
          `/api/faqs/product/${owned.productId}`,
          replacementFaqPayload(content)
        ).then(({ status, body }) => {
          expect(status, "Admin replaces the exact product FAQ").to.equal(200);
          expect(body).to.include({ message: "FAQs updated successfully" });
        })
      )
      .then(() => loginAs("public"))
      .then(() => assertReplacementPublicReads());
  });
});
