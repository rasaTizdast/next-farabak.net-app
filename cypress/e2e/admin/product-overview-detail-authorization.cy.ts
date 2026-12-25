export {};

type RoleKey = "admin" | "public" | "branchA";
type RoleName = "Admin" | "Public" | "Branch";

type ApiReply = {
  status: number | null;
  bodyText: string;
  contentType: string | null;
  transportError: string | null;
};

type ObjectReply = {
  status: number | null;
  contentType: string | null;
  base64: string | null;
  redirected: boolean | null;
  transportError: string | null;
};

type ProductIdentity = {
  ProductId: number;
  Type: string;
  productSlug: string;
  Name: string;
  CategoryId: number;
  CategoryContentId: string;
};

type DetailRow = {
  ProductOverviewDetailsId: number;
  Title: string;
  Description: string;
  Img: string;
};

type AssociationRow = DetailRow & { ProductName: string };

type PublicState = {
  productStatus: number | null;
  product: ProductIdentity | null;
  associationStatus: number | null;
  associations: AssociationRow[];
  detailListStatus: number | null;
  details: DetailRow[];
  objectA: ObjectReply;
  objectB: ObjectReply;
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

type ProductOverviewDetailCreated = {
  savedDetails?: Array<{
    ProductOverviewDetailsId: number;
    Title: string;
    Description: string;
    Img: string;
  }>;
};

type TestFixture = {
  suffix: string;
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  subcategoryId: number;
  subcategoryName: string;
  subcategorySlug: string;
  productId: number;
  productName: string;
  productDescription: string;
  productSlug: string;
  detailAId: number;
  detailATitle: string;
  detailADescription: string;
  detailAImg: string;
  detailAObjectUrl: string;
  detailBId: number;
  detailBTitle: string;
  detailBDescription: string;
  detailBImg: string;
  detailBObjectUrl: string;
  bucketName: string;
  bucketUrl: string;
  detailCreateAttempted: boolean;
  detailAAdminUnassociated: boolean;
};

const pngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJk0AAAAASUVORK5CYII=";

const fixture: TestFixture = {
  suffix: "",
  categoryId: 0,
  categoryName: "",
  categorySlug: "",
  subcategoryId: 0,
  subcategoryName: "",
  subcategorySlug: "",
  productId: 0,
  productName: "",
  productDescription: "",
  productSlug: "",
  detailAId: 0,
  detailATitle: "",
  detailADescription: "",
  detailAImg: "",
  detailAObjectUrl: "",
  detailBId: 0,
  detailBTitle: "",
  detailBDescription: "",
  detailBImg: "",
  detailBObjectUrl: "",
  bucketName: "",
  bucketUrl: "",
  detailCreateAttempted: false,
  detailAAdminUnassociated: false,
};

const browserRequestCypressTimeoutMs = 15_000;

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function browserFetch(
  browserWindow: Window,
  url: string,
  method = "GET",
  body?: unknown
): Promise<ApiReply> {
  const headers = body === undefined ? undefined : { "Content-Type": "application/json" };

  // A single browser fetch has no implicit retry; this is important for fixture writes/deletes.
  return browserWindow
    .fetch(url, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
    })
    .then(async (response) => ({
      status: response.status,
      bodyText: await response.text(),
      contentType: response.headers.get("content-type"),
      transportError: null,
    }))
    .catch((error: unknown) => ({
      status: null,
      bodyText: "",
      contentType: null,
      transportError: error instanceof Error ? error.message : String(error),
    }));
}

function apiRequest(url: string, method = "GET", body?: unknown): Cypress.Chainable<ApiReply> {
  return cy
    .window({ log: false })
    .then({ timeout: browserRequestCypressTimeoutMs }, (browserWindow) =>
      browserFetch(browserWindow, url, method, body)
    );
}

// Cypress unwraps a returned command chain at runtime; its chain type does not fully model that.
function typedChain<T>(chain: unknown): Cypress.Chainable<T> {
  return chain as Cypress.Chainable<T>;
}

function readObject(browserWindow: Window, url: string): Promise<ObjectReply> {
  return browserWindow
    .fetch(url, { cache: "no-store", credentials: "omit", redirect: "error" })
    .then(async (response) => {
      const bytes = new Uint8Array(await response.arrayBuffer());
      const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
      return {
        status: response.status,
        contentType:
          response.status === 200
            ? (response.headers.get("content-type")?.split(";")[0] ?? null)
            : null,
        base64: response.status === 200 ? browserWindow.btoa(binary) : null,
        redirected: response.redirected,
        transportError: null,
      };
    })
    .catch((error: unknown) => ({
      status: null,
      contentType: null,
      base64: null,
      redirected: null,
      transportError: error instanceof Error ? error.message : String(error),
    }));
}

function readPublicState(): Cypress.Chainable<PublicState> {
  return cy.window({ log: false }).then(async (browserWindow) => {
    const [productReply, associationReply, detailListReply, objectA, objectB] = await Promise.all([
      browserFetch(browserWindow, `/api/products/getProductBySlug/${fixture.productSlug}`),
      browserFetch(
        browserWindow,
        `/api/productOverviewDetails/getProductOverviewDetails/${fixture.productId}`
      ),
      browserFetch(browserWindow, "/api/productOverviewDetails/getAll"),
      readObject(browserWindow, fixture.detailAObjectUrl),
      readObject(browserWindow, fixture.detailBObjectUrl),
    ]);

    const productBody = parseJson(productReply.bodyText) as Partial<ProductIdentity> | null;
    const associationBody = parseJson(associationReply.bodyText) as Array<
      Partial<AssociationRow>
    > | null;
    const detailListBody = parseJson(detailListReply.bodyText) as Array<Partial<DetailRow>> | null;
    const product = productBody
      ? {
          ProductId: productBody.ProductId as number,
          Type: productBody.Type as string,
          productSlug: productBody.productSlug as string,
          Name: productBody.Name as string,
          CategoryId: productBody.CategoryId as number,
          CategoryContentId: productBody.CategoryContentId as string,
        }
      : null;
    const associations = Array.isArray(associationBody)
      ? associationBody
          .map((row) => ({
            ProductOverviewDetailsId: row.ProductOverviewDetailsId as number,
            Title: row.Title as string,
            Description: row.Description as string,
            Img: row.Img as string,
            ProductName: row.ProductName as string,
          }))
          .sort((left, right) => left.ProductOverviewDetailsId - right.ProductOverviewDetailsId)
      : [];
    const details = Array.isArray(detailListBody)
      ? detailListBody
          .filter(
            (row) =>
              row.ProductOverviewDetailsId === fixture.detailAId ||
              row.ProductOverviewDetailsId === fixture.detailBId
          )
          .map((row) => ({
            ProductOverviewDetailsId: row.ProductOverviewDetailsId as number,
            Title: row.Title as string,
            Description: row.Description as string,
            Img: row.Img as string,
          }))
          .sort((left, right) => left.ProductOverviewDetailsId - right.ProductOverviewDetailsId)
      : [];

    return {
      productStatus: productReply.status,
      product,
      associationStatus: associationReply.status,
      associations,
      detailListStatus: detailListReply.status,
      details,
      objectA,
      objectB,
    };
  });
}

function expectedProduct(): ProductIdentity {
  return {
    ProductId: fixture.productId,
    Type: fixture.productName,
    productSlug: fixture.productSlug,
    Name: fixture.productDescription,
    CategoryId: fixture.categoryId,
    CategoryContentId: String(fixture.subcategoryId),
  };
}

function expectedDetailA(): DetailRow {
  return {
    ProductOverviewDetailsId: fixture.detailAId,
    Title: fixture.detailATitle,
    Description: fixture.detailADescription,
    Img: fixture.detailAImg,
  };
}

function expectedDetailB(): DetailRow {
  return {
    ProductOverviewDetailsId: fixture.detailBId,
    Title: fixture.detailBTitle,
    Description: fixture.detailBDescription,
    Img: fixture.detailBImg,
  };
}

function expectedAssociation(detail: DetailRow): AssociationRow {
  return { ...detail, ProductName: fixture.productName };
}

function expectedObject(status: number): ObjectReply {
  return {
    status,
    contentType: status === 200 ? "image/png" : null,
    base64: status === 200 ? pngBase64 : null,
    redirected: false,
    transportError: null,
  };
}

function expectedState(
  associatedDetails: DetailRow[],
  masterDetails: DetailRow[],
  objectAStatus = 200,
  objectBStatus = 200
): PublicState {
  return {
    productStatus: 200,
    product: expectedProduct(),
    associationStatus: associatedDetails.length > 0 ? 200 : 404,
    associations: associatedDetails
      .map(expectedAssociation)
      .sort((left, right) => left.ProductOverviewDetailsId - right.ProductOverviewDetailsId),
    detailListStatus: 200,
    details: [...masterDetails].sort(
      (left, right) => left.ProductOverviewDetailsId - right.ProductOverviewDetailsId
    ),
    objectA: expectedObject(objectAStatus),
    objectB: expectedObject(objectBStatus),
  };
}

function assertStateAfterRequest(
  label: string,
  reply: ApiReply,
  expectedStatus: number,
  stateExpectation: PublicState
): Cypress.Chainable<PublicState> {
  return readPublicState().then((observed) => {
    const stateMatches = JSON.stringify(observed) === JSON.stringify(stateExpectation);
    const requestMatches = reply.transportError === null && reply.status === expectedStatus;
    expect(
      requestMatches && stateMatches,
      `${label}: HTTP ${String(reply.status)} ${reply.transportError ?? ""} ${reply.bodyText}; readback ${JSON.stringify(observed)}`
    ).to.equal(true);
    return observed;
  });
}

function readLiveProfile(expectedUserId: number, expectedRole: RoleName) {
  return apiRequest("/api/auth/profile").then((reply) => {
    expect(reply.transportError, "profile request transport").to.equal(null);
    expect(reply.status, "live profile status").to.equal(200);
    const body = parseJson(reply.bodyText) as {
      user?: { userId?: number; role?: string } | null;
    } | null;
    expect(body?.user, "live profile user").not.to.equal(null);
    expect(body?.user?.userId, "live seeded identity ID").to.equal(expectedUserId);
    expect(body?.user?.role, "live seeded identity role").to.equal(expectedRole);
  });
}

function clearAuthentication() {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() =>
      cy.window({ log: false }).then((browserWindow) => browserWindow.sessionStorage.clear())
    );
}

function loginAs(role: RoleKey, expectedRole: RoleName): Cypress.Chainable<number> {
  let seededUserId = 0;
  return clearAuthentication()
    .then(() => cy.task<number>("admin:user-id", role, { log: false }))
    .then((userId) => {
      seededUserId = userId;
      return cy.task<string>("admin:user-role", role, { log: false });
    })
    .then((seededRole) => {
      expect(seededRole, `${role} seeded database role`).to.equal(expectedRole);
      return cy.task<{ username: string; password: string }>("admin:credentials", role, {
        log: false,
      });
    })
    .then(({ username, password }) =>
      apiRequest("/api/auth/login", "POST", { username, password }).then((reply) => {
        expect(reply.transportError, `${role} login transport`).to.equal(null);
        expect(reply.status, `${role} login status`).to.equal(200);
        const body = parseJson(reply.bodyText) as { role?: string } | null;
        expect(body?.role, `${role} login response role`).to.equal(expectedRole);
        return readLiveProfile(seededUserId, expectedRole).then(() => seededUserId);
      })
    );
}

function captureRunnerBucket() {
  return cy.document({ log: false }).then((document) => {
    const candidates = Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="dns-prefetch"]')
    ).map((link) => link.href);
    const bucketHref = candidates.find((href) => {
      try {
        return new URL(href).pathname.includes("farabak-admin-test-");
      } catch {
        return false;
      }
    });
    expect(bucketHref, "runner-owned bucket dns-prefetch link").to.be.a("string");

    const bucketUrl = new URL(bucketHref!);
    expect(bucketUrl.protocol, "local storage protocol").to.equal("http:");
    expect(["127.0.0.1", "localhost", "[::1]"], "loopback storage host").to.include(
      bucketUrl.hostname
    );
    expect(bucketUrl.port, "local storage port").not.to.equal("");
    expect(bucketUrl.username, "storage URL username").to.equal("");
    expect(bucketUrl.password, "storage URL password").to.equal("");
    expect(bucketUrl.search, "storage URL query").to.equal("");
    expect(bucketUrl.hash, "storage URL fragment").to.equal("");

    const segments = bucketUrl.pathname.split("/").filter(Boolean);
    expect(segments, "bucket path segments").to.have.length(1);
    fixture.bucketName = segments[0];
    expect(fixture.bucketName, "current runner bucket name").to.match(
      /^farabak-admin-test-[a-f0-9]{24}-[a-z0-9]{1,12}$/
    );
    bucketUrl.pathname = `/${fixture.bucketName}`;
    fixture.bucketUrl = bucketUrl.toString().replace(/\/$/, "");
    fixture.detailAObjectUrl = objectUrl(fixture.detailAImg);
    fixture.detailBObjectUrl = objectUrl(fixture.detailBImg);
    expect(fixture.detailAObjectUrl, "precomputed exact detail A object URL").to.equal(
      `${fixture.bucketUrl}/overview-details-images/e2e-detail-${fixture.suffix}-a.png`
    );
    expect(fixture.detailBObjectUrl, "precomputed exact detail B object URL").to.equal(
      `${fixture.bucketUrl}/overview-details-images/e2e-detail-${fixture.suffix}-b.png`
    );
    return null;
  });
}

function objectUrl(imgPath: string): string {
  expect(imgPath, "overview detail Img path").to.match(/^\/[a-z0-9-]+\.png$/);
  expect(imgPath, "overview detail Img path traversal").not.to.include("..");
  return `${fixture.bucketUrl}/overview-details-images${imgPath}`;
}

function assertUniqueHierarchyReadback() {
  return apiRequest("/api/categories/getAll").then((reply) => {
    expect(reply.transportError, "category readback transport").to.equal(null);
    expect(reply.status, "category readback status").to.equal(200);
    const categories = parseJson(reply.bodyText) as CategoryIndexRow[] | null;
    expect(categories, "category readback rows").to.be.an("array");
    const matches = categories!.filter(
      (row) =>
        row.CategoryID === fixture.categoryId &&
        row.Name === fixture.categoryName &&
        row.Slug === fixture.categorySlug
    );
    expect(matches, "exact test category readback").to.have.length(1);
    const subcategoryMatches = matches[0].Subcategories.filter(
      (subcategory) =>
        Number(subcategory.CategoryContentId) === fixture.subcategoryId &&
        subcategory.CategoryID === fixture.categoryId &&
        subcategory.Name === fixture.subcategoryName &&
        subcategory.Slug === fixture.subcategorySlug
    );
    expect(subcategoryMatches, "exact test subcategory hierarchy").to.have.length(1);
    return null;
  });
}

function createCategoryHierarchy() {
  return apiRequest("/api/categories/createCategory", "POST", {
    type: "Category",
    data: {
      name: fixture.categoryName,
      slug: fixture.categorySlug,
      available: true,
      seoTitle: fixture.categoryName,
      seoDescription: fixture.categoryName,
      seoKeywords: [fixture.categorySlug],
    },
  })
    .then((reply) => {
      expect(reply.transportError, "create test category transport").to.equal(null);
      expect(reply.status, "create test category status").to.equal(201);
      const body = parseJson(reply.bodyText) as { category?: { CategoryID?: number } } | null;
      fixture.categoryId = body?.category?.CategoryID ?? 0;
      expect(fixture.categoryId, "created test category ID").to.be.greaterThan(0);
      return apiRequest("/api/categories/createSubcategory", "POST", {
        type: "Subcategory",
        data: {
          name: fixture.subcategoryName,
          slug: fixture.subcategorySlug,
          available: true,
          parentCategoryId: fixture.categoryId,
          seoTitle: fixture.subcategoryName,
          seoDescription: fixture.subcategoryName,
          seoKeywords: [fixture.subcategorySlug],
        },
      });
    })
    .then((reply) => {
      expect(reply.transportError, "create test subcategory transport").to.equal(null);
      expect(reply.status, "create test subcategory status").to.equal(200);
      const body = parseJson(reply.bodyText) as {
        subcategory?: { CategoryContentId?: number };
      } | null;
      fixture.subcategoryId = body?.subcategory?.CategoryContentId ?? 0;
      expect(fixture.subcategoryId, "created test subcategory ID").to.be.greaterThan(0);
      return assertUniqueHierarchyReadback();
    });
}

function createProduct() {
  return apiRequest("/api/admin/products/createNewProduct", "POST", {
    Type: fixture.productName,
    Slug: fixture.productSlug,
    Description: fixture.productDescription,
    CategoryId: fixture.categoryId,
    CategoryContentId: String(fixture.subcategoryId),
    Available: true,
    Price: "0",
    Discount: "0",
    Name: fixture.productDescription,
    SEO_Title: fixture.productName,
    SEO_Description: fixture.productDescription,
    img1: "",
    img2: "",
    productBlog: "",
  })
    .then((reply) => {
      expect(reply.transportError, "create test product transport").to.equal(null);
      expect(reply.status, "create test product status").to.equal(201);
      const body = parseJson(reply.bodyText) as { ProductId?: number } | null;
      fixture.productId = body?.ProductId ?? 0;
      expect(fixture.productId, "created test product ID").to.be.greaterThan(0);
      return apiRequest(`/api/products/getProductBySlug/${fixture.productSlug}`);
    })
    .then((reply) => {
      expect(reply.transportError, "test product public read transport").to.equal(null);
      expect(reply.status, "test product public read status").to.equal(200);
      const body = parseJson(reply.bodyText) as Partial<ProductIdentity> | null;
      expect(body).to.include(expectedProduct());
      return null;
    });
}

function createOverviewDetails() {
  const imageAName = `e2e-detail-${fixture.suffix}-a`;
  const imageBName = `e2e-detail-${fixture.suffix}-b`;
  fixture.detailCreateAttempted = true;
  return apiRequest("/api/productOverviewDetails/create", "POST", {
    overviewDetails: [
      {
        title: fixture.detailATitle,
        description: fixture.detailADescription,
        image: { base64: pngBase64, contentType: "image/png", fileName: imageAName },
      },
      {
        title: fixture.detailBTitle,
        description: fixture.detailBDescription,
        image: { base64: pngBase64, contentType: "image/png", fileName: imageBName },
      },
    ],
  })
    .then((reply) => {
      expect(reply.transportError, "create test overview details transport").to.equal(null);
      expect(reply.status, "create test overview details status").to.equal(201);
      const body = parseJson(reply.bodyText) as ProductOverviewDetailCreated | null;
      const savedDetails = body?.savedDetails ?? [];
      const detailA = savedDetails.find((detail) => detail.Title === fixture.detailATitle);
      const detailB = savedDetails.find((detail) => detail.Title === fixture.detailBTitle);
      fixture.detailAId = detailA?.ProductOverviewDetailsId ?? 0;
      fixture.detailBId = detailB?.ProductOverviewDetailsId ?? 0;
      expect(fixture.detailAImg, "expected detail A Img from sanitized filename").to.equal(
        `/${imageAName}.png`
      );
      expect(fixture.detailBImg, "expected detail B Img from sanitized filename").to.equal(
        `/${imageBName}.png`
      );
      expect(savedDetails, "created detail rows").to.have.length(2);
      expect(fixture.detailAId, "created detail A ID").to.be.greaterThan(0);
      expect(fixture.detailBId, "created detail B ID").to.be.greaterThan(0);
      expect(fixture.detailAId, "distinct overview detail IDs").not.to.equal(fixture.detailBId);
      expect(detailA).to.include({
        Title: fixture.detailATitle,
        Description: fixture.detailADescription,
        Img: `/${imageAName}.png`,
      });
      expect(detailB).to.include({
        Title: fixture.detailBTitle,
        Description: fixture.detailBDescription,
        Img: `/${imageBName}.png`,
      });
      return readPublicState();
    })
    .then((state) => {
      expect(
        JSON.stringify(state),
        "independent public detail-list read and both exact PNG objects before association"
      ).to.equal(
        JSON.stringify(expectedState([], [expectedDetailA(), expectedDetailB()], 200, 200))
      );
      return null;
    });
}

function associateDetail(detailId: number): Cypress.Chainable<ApiReply> {
  return apiRequest("/api/productOverviewDetails", "POST", [
    {
      ProductOverviewDetailsId: detailId,
      ProductId: fixture.productId,
      ProductName: fixture.productName,
    },
  ]);
}

function updateAssociations(detailIds: number[]): Cypress.Chainable<ApiReply> {
  return apiRequest("/api/productOverviewDetails/update", "PUT", {
    productId: fixture.productId,
    selectedDetails: detailIds.map((ProductOverviewDetailsId) => ({ ProductOverviewDetailsId })),
    ProductName: fixture.productName,
  });
}

function assertDeniedMutation(
  label: string,
  method: string,
  url: string,
  body: unknown,
  expectedStatus: number
): Cypress.Chainable<PublicState> {
  return apiRequest(url, method, body).then((reply) =>
    assertStateAfterRequest(
      label,
      reply,
      expectedStatus,
      expectedState([expectedDetailA()], [expectedDetailA(), expectedDetailB()])
    )
  );
}

function runDeniedRoleMatrix(roleLabel: string, expectedStatus: number) {
  return assertDeniedMutation(
    `${roleLabel} POST cannot add detail B`,
    "POST",
    "/api/productOverviewDetails",
    [
      {
        ProductOverviewDetailsId: fixture.detailBId,
        ProductId: fixture.productId,
        ProductName: fixture.productName,
      },
    ],
    expectedStatus
  )
    .then(() =>
      assertDeniedMutation(
        `${roleLabel} PUT cannot replace detail A with B`,
        "PUT",
        "/api/productOverviewDetails/update",
        {
          productId: fixture.productId,
          selectedDetails: [{ ProductOverviewDetailsId: fixture.detailBId }],
          ProductName: fixture.productName,
        },
        expectedStatus
      )
    )
    .then(() =>
      assertDeniedMutation(
        `${roleLabel} DELETE cannot remove detail A`,
        "DELETE",
        `/api/productOverviewDetails/delete/${fixture.detailAId}`,
        undefined,
        expectedStatus
      )
    );
}

function assertAdminMutation(
  label: string,
  reply: ApiReply,
  expectedStatus: number,
  stateExpectation: PublicState
): Cypress.Chainable<PublicState> {
  return assertStateAfterRequest(label, reply, expectedStatus, stateExpectation);
}

function cleanupFailure(failures: string[], label: string, message: string) {
  failures.push(`${label}: ${message}`);
}

function cleanupJson<T>(
  reply: ApiReply,
  expectedStatus: number,
  label: string,
  failures: string[]
): T | null {
  if (reply.transportError !== null) {
    cleanupFailure(failures, label, `transport error: ${reply.transportError}`);
    return null;
  }
  if (reply.status !== expectedStatus) {
    cleanupFailure(
      failures,
      label,
      `expected HTTP ${expectedStatus}, received ${String(reply.status)}`
    );
    return null;
  }
  const parsed = parseJson(reply.bodyText);
  if (parsed === null) {
    cleanupFailure(failures, label, "response body was not valid JSON");
    return null;
  }
  return parsed as T;
}

function cleanupLoginAdmin(failures: string[]): Cypress.Chainable<boolean> {
  return typedChain<boolean>(
    clearAuthentication()
      .then(() =>
        cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
          log: false,
        })
      )
      .then(({ username, password }) =>
        apiRequest("/api/auth/login", "POST", { username, password }).then((reply) => {
          const body = cleanupJson<{ role?: string }>(reply, 200, "Admin cleanup login", failures);
          if (body?.role !== "Admin") {
            cleanupFailure(
              failures,
              "Admin cleanup login",
              "live login response did not confirm Admin"
            );
            return false;
          }
          return apiRequest("/api/auth/profile").then((profileReply) => {
            const profile = cleanupJson<{ user?: { userId?: number; role?: string } | null }>(
              profileReply,
              200,
              "Admin cleanup profile",
              failures
            );
            if (
              profile?.user?.role !== "Admin" ||
              !(profile.user.userId && profile.user.userId > 0)
            ) {
              cleanupFailure(
                failures,
                "Admin cleanup profile",
                "live profile did not confirm Admin"
              );
              return false;
            }
            return true;
          });
        })
      )
  );
}

function recoverProduct(failures: string[]): Cypress.Chainable<ProductIdentity | null | false> {
  return typedChain<ProductIdentity | null | false>(
    apiRequest(`/api/products/getProductBySlug/${fixture.productSlug}`).then((reply) => {
      if (reply.status === 404 && reply.transportError === null) {
        return cy.wrap(null, { log: false });
      }
      const product = cleanupJson<Partial<ProductIdentity>>(
        reply,
        200,
        "product ownership read",
        failures
      );
      if (!product) return cy.wrap(false, { log: false });
      const exact =
        product.Type === fixture.productName &&
        product.productSlug === fixture.productSlug &&
        product.Name === fixture.productDescription &&
        product.CategoryId === fixture.categoryId &&
        product.CategoryContentId === String(fixture.subcategoryId) &&
        Number.isSafeInteger(product.ProductId) &&
        (fixture.productId === 0 || product.ProductId === fixture.productId);
      if (!exact) {
        cleanupFailure(
          failures,
          "product ownership",
          "unique slug did not match the exact fixture values and captured ID"
        );
        return cy.wrap(false, { log: false });
      }
      fixture.productId = product.ProductId as number;
      return cy.wrap(product as ProductIdentity, { log: false });
    })
  );
}

function recoverDetails(failures: string[]): Cypress.Chainable<DetailRow[]> {
  return apiRequest("/api/productOverviewDetails/getAll").then((reply) => {
    const rows = cleanupJson<Array<Partial<DetailRow>>>(
      reply,
      200,
      "overview detail ownership read",
      failures
    );
    if (!rows) return [];

    const recoverOne = (
      label: "A" | "B",
      title: string,
      description: string,
      img: string,
      capturedId: number
    ): DetailRow | null => {
      if (!title || !description || !img) return null;
      const matches = rows.filter((row) => row.Title === title);
      if (matches.length === 0) return null;
      if (matches.length !== 1) {
        cleanupFailure(
          failures,
          `detail ${label} ownership`,
          "unique title matched multiple master rows"
        );
        return null;
      }
      const row = matches[0];
      if (
        row.Description !== description ||
        row.Img !== img ||
        !Number.isSafeInteger(row.ProductOverviewDetailsId) ||
        (capturedId > 0 && row.ProductOverviewDetailsId !== capturedId)
      ) {
        cleanupFailure(
          failures,
          `detail ${label} ownership`,
          "title did not match exact description, Img path, and captured ID"
        );
        return null;
      }
      if (label === "A") fixture.detailAId = row.ProductOverviewDetailsId as number;
      else fixture.detailBId = row.ProductOverviewDetailsId as number;
      return row as DetailRow;
    };

    const detailA = recoverOne(
      "A",
      fixture.detailATitle,
      fixture.detailADescription,
      fixture.detailAImg || `/${`e2e-detail-${fixture.suffix}-a`}.png`,
      fixture.detailAId
    );
    const detailB = recoverOne(
      "B",
      fixture.detailBTitle,
      fixture.detailBDescription,
      fixture.detailBImg || `/${`e2e-detail-${fixture.suffix}-b`}.png`,
      fixture.detailBId
    );
    return [detailA, detailB].filter((row): row is DetailRow => row !== null);
  });
}

function readCleanupAssociations(
  productId: number,
  failures: string[]
): Cypress.Chainable<AssociationRow[] | null> {
  return typedChain<AssociationRow[] | null>(
    apiRequest(`/api/productOverviewDetails/getProductOverviewDetails/${productId}`).then(
      (reply) => {
        if (reply.transportError !== null) {
          cleanupFailure(
            failures,
            "product association ownership read",
            `transport error: ${reply.transportError}`
          );
          return cy.wrap(null, { log: false });
        }
        if (reply.status === 404) return cy.wrap([], { log: false });
        const rows = cleanupJson<Array<Partial<AssociationRow>>>(
          reply,
          200,
          "product association ownership read",
          failures
        );
        if (!rows) return cy.wrap(null, { log: false });
        const ownedIds = new Set([fixture.detailAId, fixture.detailBId]);
        if (
          rows.some(
            (row) =>
              !ownedIds.has(row.ProductOverviewDetailsId ?? 0) ||
              row.ProductName !== fixture.productName
          )
        ) {
          cleanupFailure(
            failures,
            "product association ownership",
            "product has an association outside the exact test detail set"
          );
          return cy.wrap(null, { log: false });
        }
        return cy.wrap(rows as AssociationRow[], { log: false });
      }
    )
  );
}

function deleteOwnedProduct(failures: string[]): Cypress.Chainable<boolean> {
  return typedChain<boolean>(
    recoverProduct(failures).then((product) => {
      if (product === false) return cy.wrap(false, { log: false });
      if (product === null) {
        if (fixture.productId === 0) return cy.wrap(true, { log: false });
        return readCleanupAssociations(fixture.productId, failures).then((associations) => {
          if (associations === null || associations.length > 0) {
            cleanupFailure(
              failures,
              "product cleanup",
              "product route was absent but association absence was not proven"
            );
            return cy.wrap(false, { log: false });
          }
          return cy.wrap(true, { log: false });
        });
      }
      return readCleanupAssociations(product.ProductId, failures).then((associations) => {
        if (associations === null) return cy.wrap(false, { log: false });
        if (
          associations.some(
            (row) => ![fixture.detailAId, fixture.detailBId].includes(row.ProductOverviewDetailsId)
          )
        ) {
          cleanupFailure(
            failures,
            "product cleanup",
            "association ownership was not limited to test details"
          );
          return cy.wrap(false, { log: false });
        }
        return apiRequest(`/api/admin/products/${product.ProductId}`, "DELETE").then((reply) => {
          if (reply.transportError !== null || ![200, 404].includes(reply.status ?? 0)) {
            cleanupFailure(
              failures,
              "product cleanup",
              `delete returned HTTP ${String(reply.status)} ${reply.transportError ?? reply.bodyText}`
            );
          }
          return recoverProduct(failures).then((remainingProduct) => {
            if (remainingProduct === false) return cy.wrap(false, { log: false });
            if (remainingProduct !== null) {
              cleanupFailure(
                failures,
                "product cleanup",
                "exact test product remains after the single delete attempt"
              );
              return cy.wrap(false, { log: false });
            }
            return readCleanupAssociations(product.ProductId, failures).then(
              (remainingAssociations) => {
                if (remainingAssociations === null || remainingAssociations.length > 0) {
                  cleanupFailure(
                    failures,
                    "product cleanup",
                    "association read did not confirm the product relation is absent"
                  );
                  return cy.wrap(false, { log: false });
                }
                return cy.wrap(true, { log: false });
              }
            );
          });
        });
      });
    })
  );
}

function cleanupObjectRead(url: string, expectedStatus: number, label: string, failures: string[]) {
  return cy.window({ log: false }).then((browserWindow) =>
    readObject(browserWindow, url).then((reply) => {
      const bytesMatch = expectedStatus === 404 || reply.base64 === pngBase64;
      if (
        reply.status !== expectedStatus ||
        reply.redirected !== false ||
        reply.transportError !== null ||
        !bytesMatch ||
        (expectedStatus === 200 && reply.contentType?.split(";")[0] !== "image/png")
      ) {
        cleanupFailure(failures, label, `object oracle mismatch: ${JSON.stringify(reply)}`);
      }
      return reply;
    })
  );
}

function verifyCleanupObjectAbsent(url: string, label: string, failures: string[]) {
  if (!url) {
    cleanupFailure(failures, label, "exact object URL was not captured before detail creation");
    return cy.wrap(null, { log: false });
  }
  return cleanupObjectRead(url, 404, label, failures).then(() => null);
}

function deleteOwnedDetail(
  detail: DetailRow,
  label: "A" | "B",
  failures: string[]
): Cypress.Chainable<null> {
  return typedChain<null>(
    readCleanupAssociations(fixture.productId, failures).then((associations) => {
      if (associations === null || associations.length > 0) {
        cleanupFailure(
          failures,
          `detail ${label} cleanup`,
          "test product association was not independently confirmed absent"
        );
        return null;
      }
      return apiRequest(
        `/api/productOverviewDetails/delete/${detail.ProductOverviewDetailsId}`,
        "DELETE"
      ).then((reply) => {
        if (reply.transportError !== null || ![200, 404].includes(reply.status ?? 0)) {
          cleanupFailure(
            failures,
            `detail ${label} cleanup`,
            `delete returned HTTP ${String(reply.status)} ${reply.transportError ?? reply.bodyText}`
          );
        }
        return apiRequest("/api/productOverviewDetails/getAll").then((listReply) => {
          const rows = cleanupJson<Array<Partial<DetailRow>>>(
            listReply,
            200,
            `detail ${label} absence read`,
            failures
          );
          const remaining = rows?.filter(
            (row) => row.ProductOverviewDetailsId === detail.ProductOverviewDetailsId
          );
          if (remaining === undefined || remaining.length > 0) {
            cleanupFailure(
              failures,
              `detail ${label} cleanup`,
              "exact master detail remains after the single delete attempt"
            );
          }
          return null;
        });
      });
    })
  );
}

function cleanupDetails(
  failures: string[],
  productRemoved: boolean,
  adminReady: boolean
): Cypress.Chainable<null> {
  return typedChain<null>(
    recoverDetails(failures).then((details) => {
      const detailA = details.find(
        (detail) => detail.ProductOverviewDetailsId === fixture.detailAId
      );
      const detailB = details.find(
        (detail) => detail.ProductOverviewDetailsId === fixture.detailBId
      );
      const cleanA = typedChain<null>(
        detailA && fixture.detailAAdminUnassociated && adminReady
          ? deleteOwnedDetail(detailA, "A", failures)
          : cy.then(() => {
              if (detailA && (!fixture.detailAAdminUnassociated || !adminReady)) {
                cleanupFailure(
                  failures,
                  "detail A cleanup",
                  adminReady
                    ? "preserved because Admin did not independently move the product association to B"
                    : "preserved because an Admin cleanup identity was not confirmed"
                );
              }
              return null;
            })
      );
      return cleanA.then(() => {
        const cleanB = typedChain<null>(
          !productRemoved || !adminReady
            ? cy.then(() => {
                if (detailB) {
                  cleanupFailure(
                    failures,
                    "detail B cleanup",
                    "preserved because product/association absence was not proven"
                  );
                }
                return null;
              })
            : detailB
              ? deleteOwnedDetail(detailB, "B", failures)
              : cy.wrap(null, { log: false })
        );
        return cleanB.then(() => {
          if (!fixture.detailCreateAttempted) return cy.wrap(null, { log: false });
          return typedChain<null>(
            verifyCleanupObjectAbsent(
              fixture.detailAObjectUrl,
              "detail A exact object cleanup read",
              failures
            ).then(() =>
              verifyCleanupObjectAbsent(
                fixture.detailBObjectUrl,
                "detail B exact object cleanup read",
                failures
              ).then(() => null)
            )
          );
        });
      });
    })
  );
}

function cleanupHierarchy(failures: string[], productRemoved: boolean): Cypress.Chainable<null> {
  if (!productRemoved || fixture.categoryId === 0) return cy.wrap(null, { log: false });
  return typedChain<null>(
    apiRequest("/api/categories/getAll").then((reply) => {
      const categories = cleanupJson<CategoryIndexRow[]>(
        reply,
        200,
        "category cleanup ownership read",
        failures
      );
      if (!categories) return null;
      const matches = categories.filter(
        (category) =>
          category.Slug === fixture.categorySlug && category.Name === fixture.categoryName
      );
      if (matches.length === 0) return null;
      if (
        matches.length !== 1 ||
        matches[0].CategoryID !== fixture.categoryId ||
        matches[0].Subcategories.length !== 1 ||
        Number(matches[0].Subcategories[0].CategoryContentId) !== fixture.subcategoryId ||
        matches[0].Subcategories[0].Name !== fixture.subcategoryName ||
        matches[0].Subcategories[0].Slug !== fixture.subcategorySlug
      ) {
        cleanupFailure(
          failures,
          "category cleanup ownership",
          "hierarchy did not match exact IDs and unique values"
        );
        return null;
      }
      return apiRequest("/api/categories/delete", "DELETE", {
        categoryId: fixture.categoryId,
      }).then((deleteReply) => {
        if (deleteReply.transportError !== null || ![200, 404].includes(deleteReply.status ?? 0)) {
          cleanupFailure(
            failures,
            "category cleanup",
            `delete returned HTTP ${String(deleteReply.status)} ${deleteReply.transportError ?? deleteReply.bodyText}`
          );
        }
        return apiRequest("/api/categories/getAll").then((readReply) => {
          const remaining = cleanupJson<CategoryIndexRow[]>(
            readReply,
            200,
            "category cleanup absence read",
            failures
          );
          if (
            remaining?.some(
              (category) =>
                category.CategoryID === fixture.categoryId ||
                category.Slug === fixture.categorySlug ||
                category.Subcategories.some(
                  (subcategory) =>
                    Number(subcategory.CategoryContentId) === fixture.subcategoryId ||
                    subcategory.Slug === fixture.subcategorySlug
                )
            )
          ) {
            cleanupFailure(
              failures,
              "category cleanup",
              "test category hierarchy remains after the single delete attempt"
            );
          }
          return null;
        });
      });
    })
  );
}

function cleanupOwnedFixtures(): Cypress.Chainable<null> {
  const failures: string[] = [];
  let productRemoved = false;
  let adminReadyForCleanup = false;
  return typedChain<null>(
    cleanupLoginAdmin(failures)
      .then((adminReady) => {
        adminReadyForCleanup = adminReady;
        return adminReady ? deleteOwnedProduct(failures) : cy.wrap(false, { log: false });
      })
      .then((removed) => {
        productRemoved = removed;
        return cleanupDetails(failures, productRemoved, adminReadyForCleanup);
      })
      .then(() => cleanupHierarchy(failures, productRemoved))
      .then(() => {
        if (failures.length > 0) {
          throw new Error(`Ownership-checked cleanup incomplete: ${failures.join("; ")}`);
        }
        return null;
      })
  );
}

describe("admin product overview detail authorization", () => {
  beforeEach(() => {
    Object.assign(fixture, {
      suffix: crypto.randomUUID().replaceAll("-", "").slice(0, 12),
      categoryId: 0,
      categoryName: "",
      categorySlug: "",
      subcategoryId: 0,
      subcategoryName: "",
      subcategorySlug: "",
      productId: 0,
      productName: "",
      productDescription: "",
      productSlug: "",
      detailAId: 0,
      detailATitle: "",
      detailADescription: "",
      detailAImg: "",
      detailAObjectUrl: "",
      detailBId: 0,
      detailBTitle: "",
      detailBDescription: "",
      detailBImg: "",
      detailBObjectUrl: "",
      bucketName: "",
      bucketUrl: "",
      detailCreateAttempted: false,
      detailAAdminUnassociated: false,
    });
    fixture.categoryName = `دسته جزئیات محصول ${fixture.suffix}`;
    fixture.categorySlug = `e2edetcat${fixture.suffix}`;
    fixture.subcategoryName = `زیر‌دسته جزئیات محصول ${fixture.suffix}`;
    fixture.subcategorySlug = `e2edetsub${fixture.suffix}`;
    fixture.productName = `محصول جزئیات ${fixture.suffix}`;
    fixture.productDescription = `شرح محصول جزئیات ${fixture.suffix}`;
    fixture.productSlug = `e2edetproduct${fixture.suffix}`;
    fixture.detailATitle = `نمای محصول A ${fixture.suffix}`;
    fixture.detailADescription = `شرح نمای محصول A ${fixture.suffix}`;
    fixture.detailAImg = `/${`e2e-detail-${fixture.suffix}-a`}.png`;
    fixture.detailBTitle = `نمای محصول B ${fixture.suffix}`;
    fixture.detailBDescription = `شرح نمای محصول B ${fixture.suffix}`;
    fixture.detailBImg = `/${`e2e-detail-${fixture.suffix}-b`}.png`;
  });

  afterEach(() => cleanupOwnedFixtures());

  it("guards overview detail association writes and deletion for Admin only", () => {
    cy.visit("/auth/login");
    captureRunnerBucket()
      .then(() => loginAs("admin", "Admin"))
      .then(() => createCategoryHierarchy())
      .then(() => createProduct())
      .then(() => createOverviewDetails())
      .then(() => associateDetail(fixture.detailAId))
      .then((reply) =>
        assertAdminMutation(
          "Admin initially associates detail A",
          reply,
          200,
          expectedState([expectedDetailA()], [expectedDetailA(), expectedDetailB()])
        )
      )
      .then(() => clearAuthentication())
      .then(() => apiRequest("/api/auth/profile"))
      .then((reply) => {
        expect(reply.transportError, "anonymous profile transport").to.equal(null);
        expect(reply.status, "anonymous profile status").to.equal(200);
        expect((parseJson(reply.bodyText) as { user?: unknown } | null)?.user).to.equal(null);
        return runDeniedRoleMatrix("Anonymous", 401);
      })
      .then(() => loginAs("public", "Public"))
      .then(() => runDeniedRoleMatrix("Public", 403))
      .then(() => loginAs("branchA", "Branch"))
      .then(() => runDeniedRoleMatrix("Branch A", 403))
      .then(() => loginAs("admin", "Admin"))
      .then(() => associateDetail(fixture.detailBId))
      .then((reply) =>
        assertAdminMutation(
          "Admin adds detail B with POST",
          reply,
          200,
          expectedState(
            [expectedDetailA(), expectedDetailB()],
            [expectedDetailA(), expectedDetailB()]
          )
        )
      )
      .then(() => updateAssociations([fixture.detailBId]))
      .then((reply) =>
        assertAdminMutation(
          "Admin replaces A association with B through PUT",
          reply,
          200,
          expectedState([expectedDetailB()], [expectedDetailA(), expectedDetailB()])
        ).then(() => {
          fixture.detailAAdminUnassociated = true;
        })
      )
      .then(() => apiRequest(`/api/productOverviewDetails/delete/${fixture.detailAId}`, "DELETE"))
      .then((reply) =>
        assertAdminMutation(
          "Admin deletes now-unassociated detail A",
          reply,
          200,
          expectedState([expectedDetailB()], [expectedDetailB()], 404, 200)
        )
      )
      .then(() => loginAs("public", "Public"))
      .then(() =>
        readPublicState().then((state) => {
          expect(
            JSON.stringify(state),
            "Public reads confirm only B remains and A's master row and object are absent"
          ).to.equal(
            JSON.stringify(expectedState([expectedDetailB()], [expectedDetailB()], 404, 200))
          );
        })
      );
  });
});
