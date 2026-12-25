export {};

type RoleKey = "admin" | "public" | "branchA";
type RoleName = "Admin" | "Public" | "Branch";
type AuthProfile = { user: { userId: number; role: string } | null };
type ApiMethod = "GET" | "POST" | "DELETE";
type ApiResponse<T> = Cypress.Response<T>;
type CategoryCreated = {
  category: { CategoryID: number; Name: string; Slug: string };
};
type SubcategoryCreated = {
  subcategory: { CategoryContentId: number; CategoryID: number; Name: string; Slug: string };
};
type ProductCreated = {
  ProductId: number;
  Type: string;
  Slug: string;
  Name: string;
};
type ProductBySlug = {
  ProductId: number;
  Type: string;
  productSlug: string;
  Name: string;
};
type CategoryListRow = {
  CategoryID: number;
  Name: string;
  Slug: string;
  Subcategories: Array<{ CategoryContentId: number | string; Name: string; Slug: string }>;
};
type ProductSpecRead = { ProductSpecsId: number; Title: string; Description: string };
type ProductFaqRead = { FAQsId: number; Title: string; Description: string };
type ProductOverviewRead = {
  ProductId: number;
  ProductName: string;
  Property1: string | null;
  Property2: string | null;
  Property3: string | null;
  Property4: string | null;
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
  specTitle: string;
  specDescription: string;
  overviewName: string;
  overviewFeatures: [string, string, string];
  faqTitle: string;
  faqDescription: string;
};
type OwnedFixtures = {
  categoryId: number;
  subcategoryId: number;
  productId: number;
  content: TestContent | undefined;
};
type CleanupResponse = {
  status: number | null;
  bodyText: string;
  transportError: string | null;
};

const owned: OwnedFixtures = {
  categoryId: 0,
  subcategoryId: 0,
  productId: 0,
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
    expect(body.user?.role, "live profile role").to.equal(expectedRole);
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
              expect(body.role, `${role} login role`).to.equal(expectedRole);
              return verifyLiveProfile(userId, expectedRole);
            }
          )
        )
    );
}

function createProductBody(content: TestContent) {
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
    SEO_Title: `e2e product ${content.productSlug.slice(-12)}`,
    SEO_Description: `Product write authorization description ${content.productSlug}`,
  };
}

function specPayload(productId: number, content: TestContent) {
  return [
    {
      Name: content.specName,
      Title: content.specTitle,
      Description: content.specDescription,
      ProductId: productId,
      Available: true,
    },
  ];
}

function overviewPayload(productId: number, content: TestContent) {
  return {
    ProductId: productId,
    ProductName: content.overviewName,
    Features: content.overviewFeatures,
  };
}

function faqPayload(productId: number, content: TestContent) {
  return [
    {
      Title: content.faqTitle,
      Description: content.faqDescription,
      ProductId: productId,
      Available: true,
    },
  ];
}

function uniquePayloadValues(productId: number, content: TestContent) {
  return [
    String(productId),
    content.categoryName,
    content.categorySlug,
    content.subcategoryName,
    content.subcategorySlug,
    content.productName,
    content.productSlug,
    content.productType,
    content.productDescription,
    content.specName,
    content.specTitle,
    content.specDescription,
    content.overviewName,
    ...content.overviewFeatures,
    content.faqTitle,
    content.faqDescription,
  ];
}

function assertNoUniquePayloadEcho(body: unknown, label: string) {
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);
  const responseText = typeof body === "string" ? body : JSON.stringify(body);
  uniquePayloadValues(owned.productId, content!).forEach((value) => {
    expect(responseText, `${label} does not echo ${value}`).not.to.include(value);
  });
}

function assertDeniedWriteMatrix(
  expectedStatus: 401 | 403,
  roleLabel: string
): Cypress.Chainable<null> {
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);
  const testContent = content!;
  const requests: Array<{ url: string; body: unknown; label: string }> = [
    { url: "/api/specs", body: specPayload(owned.productId, testContent), label: "specs" },
    {
      url: "/api/productOverview",
      body: overviewPayload(owned.productId, testContent),
      label: "product overview",
    },
    { url: "/api/faqs", body: faqPayload(owned.productId, testContent), label: "FAQs" },
  ];

  requests.forEach((item) => {
    apiRequest("POST", item.url, item.body).then(({ status, body }) => {
      expect(status, `${roleLabel} ${item.label} write status`).to.equal(expectedStatus);
      assertNoUniquePayloadEcho(body, `${roleLabel} ${item.label} denial`);
    });
  });
  return cy.wrap(null, { log: false });
}

function verifyNoWrittenContent(label: string) {
  const content = owned.content;
  expect(content, "test content is initialized").not.to.equal(undefined);
  const testContent = content!;

  return apiRequest<ProductSpecRead[]>("GET", `/api/specs/${owned.productId}`)
    .then(({ status, body }) => {
      expect(status, `${label} specifications read status`).to.equal(200);
      expect(body, `${label} specifications remain empty`).to.deep.equal([]);
      expect(JSON.stringify(body)).not.to.include(testContent.specTitle);
      expect(JSON.stringify(body)).not.to.include(testContent.specDescription);
    })
    .then(() =>
      apiRequest<ProductOverviewRead>(
        "GET",
        `/api/productOverview/getProductOverview/${owned.productId}`
      ).then(({ status, body }) => {
        expect(status, `${label} product overview read status`).to.equal(404);
        expect(JSON.stringify(body)).not.to.include(testContent.overviewName);
        testContent.overviewFeatures.forEach((feature) => {
          expect(JSON.stringify(body)).not.to.include(feature);
        });
      })
    )
    .then(() =>
      apiRequest<ProductFaqRead[]>("GET", `/api/faqs/product/${owned.productId}`).then(
        ({ status, body }) => {
          expect(status, `${label} FAQs read status`).to.equal(200);
          expect(body, `${label} FAQs remain empty`).to.deep.equal([]);
          expect(JSON.stringify(body)).not.to.include(testContent.faqTitle);
          expect(JSON.stringify(body)).not.to.include(testContent.faqDescription);
        }
      )
    );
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

async function readCategoryList(win: Window, failures: string[], label: string) {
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

async function recoverExactCategory(win: Window, failures: string[]) {
  const content = owned.content;
  if (!content) return undefined;
  const categories = await readCategoryList(win, failures, "category identity read");
  if (!categories) return undefined;
  const matches = categories.filter(
    (row) => row.Slug === content.categorySlug && row.Name === content.categoryName
  );
  if (matches.length === 0) {
    if (owned.categoryId > 0) failures.push("category cleanup: captured category ID is absent");
    return undefined;
  }
  if (matches.length !== 1) {
    failures.push("category cleanup: unique slug and name did not identify one category");
    return undefined;
  }
  const category = matches[0];
  if (
    !Number.isSafeInteger(category.CategoryID) ||
    category.CategoryID <= 0 ||
    (owned.categoryId > 0 && category.CategoryID !== owned.categoryId)
  ) {
    failures.push("category cleanup: exact category identity did not match the captured ID");
    return undefined;
  }
  return category;
}

async function removeOwnedCategory(win: Window, failures: string[]) {
  const content = owned.content;
  if (!content) return;
  const category = await recoverExactCategory(win, failures);
  if (!category) return;

  const deletion = await cleanupFetch(win, "DELETE", "/api/categories/delete", {
    categoryId: category.CategoryID,
  });
  recordCleanupResponse(failures, "exact category cleanup", deletion, 200);

  const categoriesAfterDelete = await readCategoryList(
    win,
    failures,
    "category absence verification"
  );
  if (categoriesAfterDelete?.some((row) => row.Slug === content.categorySlug)) {
    failures.push("category cleanup: exact test category remains after deletion");
  }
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
  if (productAbsent) await removeOwnedCategory(win, failures);
  else failures.push("test category preserved because product absence was not proven");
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
        else failures.push("test product preserved because Admin identity could not be verified");

        if (failures.length > 0) {
          throw new Error(`Product write authorization cleanup failed:\n${failures.join("\n")}`);
        }
      })
    );
}

describe("product specification, overview, and FAQ write authorization", () => {
  beforeEach(() => {
    owned.categoryId = 0;
    owned.subcategoryId = 0;
    owned.productId = 0;
    owned.content = undefined;
    cy.visit("/");
  });

  afterEach(() => cleanupTestFixtures());

  it("allows only Admin to create product specifications, an overview, and FAQs", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const content: TestContent = {
      categoryName: `e2e product write category ${suffix}`,
      categorySlug: `e2e-prod-write-cat-${suffix}`,
      subcategoryName: `e2e product write subcategory ${suffix}`,
      subcategorySlug: `e2e-prod-write-sub-${suffix}`,
      productName: `e2e product write name ${suffix}`,
      productSlug: `e2e-prod-write-product-${suffix}`,
      productType: `e2e product write type ${suffix}`,
      productDescription: `e2e product write description ${suffix}`,
      specName: `e2e product write spec name ${suffix}`,
      specTitle: `e2e product write spec title ${suffix}`,
      specDescription: `e2e product write spec description ${suffix}`,
      overviewName: `e2e product write overview name ${suffix}`,
      overviewFeatures: [
        `e2e product write overview feature one ${suffix}`,
        `e2e product write overview feature two ${suffix}`,
        `e2e product write overview feature three ${suffix}`,
      ],
      faqTitle: `e2e product write FAQ title ${suffix}`,
      faqDescription: `e2e product write FAQ description ${suffix}`,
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
            seoTitle: `Product write category ${suffix}`,
            seoDescription: `Product write category description ${suffix}`,
            seoKeywords: [`product-write-${suffix}`],
          },
        })
      )
      .then(({ status, body }) => {
        if (Number.isSafeInteger(body.category?.CategoryID) && body.category.CategoryID > 0) {
          owned.categoryId = body.category.CategoryID;
        }
        expect(status, "Admin creates the test category").to.equal(201);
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
            seoTitle: `Product write subcategory ${suffix}`,
            seoDescription: `Product write subcategory description ${suffix}`,
            seoKeywords: [`product-write-sub-${suffix}`],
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
        expect(status, "Admin creates the test subcategory").to.equal(200);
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
          createProductBody(content)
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
      .then(() => cy.clearCookies({ log: false }))
      .then(() => cy.clearLocalStorage({ log: false }))
      .then(() => apiRequest<AuthProfile>("GET", "/api/auth/profile"))
      .then(({ status, body }) => {
        expect(status, "anonymous profile status").to.equal(200);
        expect(body.user, "anonymous profile identity").to.equal(null);
      })
      .then(() => assertDeniedWriteMatrix(401, "anonymous"))
      .then(() => verifyNoWrittenContent("after anonymous attempts"))
      .then(() => loginAs("public"))
      .then(() => assertDeniedWriteMatrix(403, "Public"))
      .then(() => loginAs("branchA"))
      .then(() => assertDeniedWriteMatrix(403, "Branch"))
      .then(() => verifyNoWrittenContent("after Public and Branch attempts"))
      .then(() => loginAs("admin"))
      .then(() =>
        apiRequest("POST", "/api/specs", specPayload(owned.productId, content)).then(
          ({ status, body }) => {
            expect(status, "Admin creates exact product specifications").to.equal(200);
            expect(body).to.include({ createdRecords: 1 });
          }
        )
      )
      .then(() =>
        apiRequest("POST", "/api/productOverview", overviewPayload(owned.productId, content)).then(
          ({ status }) => {
            expect(status, "Admin creates exact product overview").to.equal(200);
          }
        )
      )
      .then(() =>
        apiRequest("POST", "/api/faqs", faqPayload(owned.productId, content)).then(
          ({ status, body }) => {
            expect(status, "Admin creates exact product FAQs").to.equal(200);
            expect(body).to.include({ createdRecords: 1 });
          }
        )
      )
      .then(() => verifyLiveProfileTask("admin", "Admin"))
      .then(() =>
        apiRequest<ProductSpecRead[]>("GET", `/api/specs/${owned.productId}`).then(
          ({ status, body }) => {
            expect(status, "independent specification read status").to.equal(200);
            expect(body).to.have.length(1);
            expect(body[0]).to.include({
              Title: content.specTitle,
              Description: content.specDescription,
            });
          }
        )
      )
      .then(() =>
        apiRequest<ProductOverviewRead>(
          "GET",
          `/api/productOverview/getProductOverview/${owned.productId}`
        ).then(({ status, body }) => {
          expect(status, "independent overview read status").to.equal(200);
          expect(body).to.include({
            ProductId: owned.productId,
            ProductName: content.overviewName,
            Property1: content.overviewFeatures[0],
            Property2: content.overviewFeatures[1],
            Property3: content.overviewFeatures[2],
            Property4: null,
          });
        })
      )
      .then(() =>
        apiRequest<ProductFaqRead[]>("GET", `/api/faqs/product/${owned.productId}`).then(
          ({ status, body }) => {
            expect(status, "independent FAQ read status").to.equal(200);
            expect(body).to.have.length(1);
            expect(body[0]).to.include({
              Title: content.faqTitle,
              Description: content.faqDescription,
            });
          }
        )
      );
  });
});

function verifyLiveProfileTask(role: RoleKey, expectedRole: RoleName) {
  return cy
    .task<number>("admin:user-id", role, { log: false })
    .then((userId) => verifyLiveProfile(userId, expectedRole));
}
