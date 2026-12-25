export {};

type RoleKey = "admin" | "public" | "branchA";
type RoleName = "Admin" | "Public" | "Branch";
type ApiMethod = "GET" | "POST" | "DELETE";
type Credentials = { username: string; password: string };
type Reply = { status: number | null; bodyText: string; transportError: string | null };
type Profile = { user: { userId: number; role: string } | null };
type ProductBySlug = {
  ProductId: number;
  productSlug: string;
  Type: string;
  Name: string;
};
type AdminProductRow = { ProductId: number; Type: string; Name: string };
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
type FixtureContent = {
  suffix: string;
  categoryName: string;
  categorySlug: string;
  subcategoryName: string;
  subcategorySlug: string;
  productName: string;
  productType: string;
  productSlug: string;
  productDescription: string;
  fileName: string;
};
type Fixture = {
  content: FixtureContent | undefined;
  adminUserId: number;
  adminCredentials: Credentials | undefined;
  categoryId: number;
  subcategoryId: number;
  productId: number;
  mediaUploadAttempted: boolean;
  mediaKey: string | undefined;
};
type ObjectRead = {
  status: number | null;
  contentType?: string | null;
  bytes?: string;
  transportError?: string;
};

const expectedRoles: Record<RoleKey, RoleName> = {
  admin: "Admin",
  public: "Public",
  branchA: "Branch",
};

const fixturePngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWNQCKj4D8IMMAYAPwQHnbOlJQoAAAAASUVORK5CYII=";
const requestTimeout = 12_000;
const cleanupTimeout = 90_000;

let fixture: Fixture;
let appWindow: Cypress.AUTWindow | undefined;
let storageBucket: URL | undefined;

function emptyFixture(): Fixture {
  return {
    content: undefined,
    adminUserId: 0,
    adminCredentials: undefined,
    categoryId: 0,
    subcategoryId: 0,
    productId: 0,
    mediaUploadAttempted: false,
    mediaKey: undefined,
  };
}

function parseJson<T>(bodyText: string): T | undefined {
  try {
    return JSON.parse(bodyText) as T;
  } catch {
    return undefined;
  }
}

function positiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

async function browserRequest(
  win: Window,
  method: ApiMethod,
  url: string,
  body?: unknown
): Promise<Reply> {
  const init: RequestInit = {
    cache: "no-store",
    credentials: "same-origin",
    method,
    redirect: "error",
    signal: AbortSignal.timeout(requestTimeout),
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "content-type": "application/json" };
  }

  try {
    const response = await win.fetch(url, init);
    return { status: response.status, bodyText: await response.text(), transportError: null };
  } catch (error) {
    return {
      status: null,
      bodyText: "",
      transportError: error instanceof Error ? error.message : String(error),
    };
  }
}

function assertReply(reply: Reply, expectedStatus: number, label: string) {
  expect(reply.transportError, `${label} transport`).to.equal(null);
  expect(reply.status, `${label} HTTP status; body: ${reply.bodyText}`).to.equal(expectedStatus);
}

function captureStorageBucket(win: Window) {
  const candidates = Array.from(
    win.document.head.querySelectorAll<HTMLLinkElement>(
      'link[rel="preconnect"], link[rel="dns-prefetch"]'
    ),
    (link) => new URL(link.href)
  ).filter(
    (url) =>
      url.protocol === "http:" &&
      url.hostname === "127.0.0.1" &&
      url.port !== "" &&
      url.username === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === "" &&
      /^\/farabak-admin-test-[a-f\d]{24}-[a-z0-9]{1,12}$/.test(url.pathname)
  );
  expect(candidates, "one loopback bucket owned by this guarded runner").to.have.length(1);
  return candidates[0];
}

function exactMediaKey() {
  const content = fixture.content;
  if (!content || !positiveSafeInteger(fixture.productId)) {
    throw new Error("Exact ProductBlog key cannot be derived without owned fixture identity");
  }
  return `productImages/_products/${fixture.productId}/productBlog/${content.fileName}`;
}

function objectUrl(key: string) {
  if (!storageBucket) throw new Error("Runner-owned storage bucket was not captured");
  if (!/^productImages\/_products\/\d+\/productBlog\/e2e-media-[a-f\d]{12}\.png$/.test(key)) {
    throw new Error("Refusing to read an object outside the exact ProductBlog fixture path");
  }
  return new URL(`${storageBucket.pathname.replace(/\/$/, "")}/${key}`, storageBucket.origin);
}

async function readObject(win: Window, key: string): Promise<ObjectRead> {
  try {
    const response = await win.fetch(objectUrl(key), {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(requestTimeout),
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      return { status: response.status };
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      status: response.status,
      contentType: response.headers.get("content-type")?.split(";")[0],
      bytes: win.btoa(String.fromCharCode(...bytes)),
    };
  } catch (error) {
    return {
      status: null,
      transportError: error instanceof Error ? error.message : String(error),
    };
  }
}

function assertFixtureObject(read: ObjectRead, label: string) {
  expect(read.transportError, `${label} storage transport`).to.equal(undefined);
  expect(read.status, `${label} storage HTTP status`).to.equal(200);
  expect(read.contentType, `${label} exact object media type`).to.equal("image/png");
  expect(read.bytes, `${label} exact fixture PNG bytes`).to.equal(fixturePngBase64);
}

function assertNoFixtureLeak(reply: Reply, label: string) {
  const content = fixture.content;
  expect(content, "fixture identity exists").not.to.equal(undefined);
  expect(reply.bodyText, `${label} does not disclose unique slug`).not.to.include(
    content!.productSlug
  );
  expect(reply.bodyText, `${label} does not disclose unique file`).not.to.include(
    content!.fileName
  );
  expect(reply.bodyText, `${label} does not disclose object key`).not.to.include(
    fixture.mediaKey ?? exactMediaKey()
  );
  if (fixture.productId > 0) {
    expect(reply.bodyText, `${label} does not disclose ProductId`).not.to.include(
      String(fixture.productId)
    );
  }
}

function verifyProfile(role: RoleName, userId?: number) {
  return cy.window().then((win) =>
    browserRequest(win, "GET", "/api/auth/profile").then((reply) => {
      assertReply(reply, 200, `${role} profile`);
      const profile = parseJson<Profile>(reply.bodyText);
      expect(profile?.user, `${role} live profile user`).not.to.equal(null);
      expect(profile?.user?.role, `${role} live profile role`).to.equal(role);
      if (userId !== undefined) {
        expect(profile?.user?.userId, `${role} live seeded user ID`).to.equal(userId);
      }
    })
  );
}

function loginAs(role: RoleKey) {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()))
    .then(() => cy.task<number>("admin:user-id", role, { log: false }))
    .then((userId) =>
      cy.task<string>("admin:user-role", role, { log: false }).then((seededRole) => {
        expect(seededRole, `${role} seeded database role`).to.equal(expectedRoles[role]);
        return cy
          .task<Credentials>("admin:credentials", role, { log: false })
          .then((credentials) => {
            if (role === "admin") {
              fixture.adminUserId = userId;
              fixture.adminCredentials = credentials;
            }
            return cy.window({ log: false }).then((win) =>
              browserRequest(win, "POST", "/api/auth/login", credentials).then((reply) => {
                assertReply(reply, 200, `${role} login`);
                expect(parseJson<{ role?: string }>(reply.bodyText)?.role).to.equal(
                  expectedRoles[role]
                );
              })
            );
          })
          .then(() => verifyProfile(expectedRoles[role], userId));
      })
    );
}

function verifyAnonymousProfile() {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()))
    .then(() =>
      cy.window({ log: false }).then((win) =>
        browserRequest(win, "GET", "/api/auth/profile").then((reply) => {
          assertReply(reply, 200, "anonymous profile");
          expect(parseJson<Profile>(reply.bodyText)?.user, "anonymous identity").to.equal(null);
        })
      )
    );
}

function createOwnedProduct() {
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  const categoryName = `رسانه آزمایشی ${suffix}`;
  const categorySlug = `e2emediacat${suffix}`;
  const subcategoryName = `زیررسانه آزمایشی ${suffix}`;
  const subcategorySlug = `e2emediasub${suffix}`;
  const productName = `محصول رسانه ${suffix}`;
  const productType = `محصول آزمایشی ${suffix}`;
  const productSlug = `e2emediaprod${suffix}`;
  const fileName = `e2e-media-${suffix}.png`;
  fixture.content = {
    suffix,
    categoryName,
    categorySlug,
    subcategoryName,
    subcategorySlug,
    productName,
    productType,
    productSlug,
    productDescription: `ProductBlog authorization fixture ${suffix}`,
    fileName,
  };

  return cy.window().then((win) =>
    browserRequest(win, "POST", "/api/categories/createCategory", {
      type: "Category",
      data: {
        name: categoryName,
        slug: categorySlug,
        available: true,
        seoTitle: `Media auth ${suffix}`,
        seoDescription: `Unique media category ${suffix}`,
        seoKeywords: [`media${suffix}`],
      },
    })
      .then((categoryReply) => {
        assertReply(categoryReply, 201, "Admin exact category create");
        const category = parseJson<{
          category?: { CategoryID?: unknown; Name?: unknown; Slug?: unknown };
        }>(categoryReply.bodyText)?.category;
        expect(category?.Name, "created exact category name").to.equal(categoryName);
        expect(category?.Slug, "created exact category slug").to.equal(categorySlug);
        expect(positiveSafeInteger(category?.CategoryID), "created category ID").to.equal(true);
        fixture.categoryId = category!.CategoryID as number;

        return browserRequest(win, "POST", "/api/categories/createSubcategory", {
          type: "Subcategory",
          data: {
            name: subcategoryName,
            slug: subcategorySlug,
            available: true,
            parentCategoryId: fixture.categoryId,
            seoTitle: `Media sub ${suffix}`,
            seoDescription: `Unique media subcategory ${suffix}`,
            seoKeywords: [`mediasub${suffix}`],
          },
        });
      })
      .then((subcategoryReply) => {
        assertReply(subcategoryReply, 200, "Admin exact subcategory create");
        const subcategory = parseJson<{
          subcategory?: {
            CategoryContentId?: unknown;
            CategoryID?: unknown;
            Name?: unknown;
            Slug?: unknown;
          };
        }>(subcategoryReply.bodyText)?.subcategory;
        expect(subcategory?.Name, "created exact subcategory name").to.equal(subcategoryName);
        expect(subcategory?.Slug, "created exact subcategory slug").to.equal(subcategorySlug);
        expect(Number(subcategory?.CategoryID), "created subcategory parent ID").to.equal(
          fixture.categoryId
        );
        const subcategoryId = Number(subcategory?.CategoryContentId);
        expect(
          Number.isSafeInteger(subcategoryId) && subcategoryId > 0,
          "created subcategory ID"
        ).to.equal(true);
        fixture.subcategoryId = subcategoryId;

        return browserRequest(win, "POST", "/api/admin/products/createNewProduct", {
          Type: productType,
          Slug: productSlug,
          Description: fixture.content!.productDescription,
          CategoryId: fixture.categoryId,
          CategoryContentId: String(fixture.subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: productName,
          SEO_Title: `Media auth ${suffix}`,
          SEO_Description: `Unique media product ${suffix}`,
        });
      })
      .then((productReply) => {
        assertReply(productReply, 201, "Admin exact product create");
        const product = parseJson<{ ProductId?: unknown }>(productReply.bodyText);
        expect(positiveSafeInteger(product?.ProductId), "created ProductId").to.equal(true);
        fixture.productId = product!.ProductId as number;
      })
  );
}

function uploadFixtureMedia() {
  return cy.window().then(async (win) => {
    const content = fixture.content;
    if (!content || !positiveSafeInteger(fixture.productId)) {
      throw new Error("ProductBlog upload refused without an exact test product");
    }
    const bytes = Uint8Array.from(win.atob(fixturePngBase64), (character) =>
      character.charCodeAt(0)
    );
    const fileBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(fileBuffer).set(bytes);
    const formData = new win.FormData();
    formData.append("file", new win.File([fileBuffer], content.fileName, { type: "image/png" }));
    formData.append("productId", String(fixture.productId));
    fixture.mediaUploadAttempted = true;
    const response = await win.fetch("/api/products/productBlog/upload", {
      body: formData,
      credentials: "same-origin",
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(requestTimeout),
    });
    const bodyText = await response.text();
    expect(response.status, `Admin ProductBlog upload HTTP status; body: ${bodyText}`).to.equal(
      200
    );
    const body = parseJson<{ url?: unknown }>(bodyText);
    const exactKey = exactMediaKey();
    expect(body?.url, "Admin ProductBlog upload returned exact product-owned key").to.equal(
      exactKey
    );
    fixture.mediaKey = exactKey;
    const read = await readObject(win, exactKey);
    assertFixtureObject(read, "independent post-upload");
  });
}

function expectDeniedDelete(expectedStatus: 401 | 403, label: string) {
  return cy.window().then((win) =>
    browserRequest(win, "DELETE", "/api/products/productBlog/delete", {
      key: fixture.mediaKey,
    }).then((reply) => {
      assertReply(reply, expectedStatus, `${label} ProductBlog DELETE`);
      assertNoFixtureLeak(reply, `${label} denial`);
      const body = parseJson<{ success?: unknown; error?: unknown }>(reply.bodyText);
      expect(body?.success, `${label} denial is unsuccessful`).to.equal(false);
      expect(body?.error, `${label} denial reason`).to.be.a("string");
      return readObject(win, fixture.mediaKey!).then((read) =>
        assertFixtureObject(read, `${label} after denied delete`)
      );
    })
  );
}

function expectAdminDelete() {
  return cy.window().then((win) =>
    browserRequest(win, "DELETE", "/api/products/productBlog/delete", {
      key: fixture.mediaKey,
    }).then((reply) => {
      assertReply(reply, 200, "Admin exact ProductBlog DELETE");
      expect(parseJson<{ success?: unknown }>(reply.bodyText)?.success).to.equal(true);
      return readObject(win, fixture.mediaKey!).then((read) => {
        expect(read.transportError, "Admin delete direct-read transport").to.equal(undefined);
        expect(read.status, "Admin delete removes exact object from isolated bucket").to.equal(404);
      });
    })
  );
}

async function cleanupRequest(
  win: Window,
  method: ApiMethod,
  url: string,
  body?: unknown
): Promise<Reply> {
  return browserRequest(win, method, url, body);
}

function cleanupJson<T>(reply: Reply): T | undefined {
  return parseJson<T>(reply.bodyText);
}

function checkCleanupReply(
  failures: string[],
  label: string,
  reply: Reply,
  expectedStatus: number
) {
  if (reply.transportError) failures.push(`${label}: ${reply.transportError}`);
  else if (reply.status !== expectedStatus) {
    failures.push(`${label}: expected HTTP ${expectedStatus}, received ${reply.status}`);
  }
}

async function ensureAdminForCleanup(win: Window, failures: string[]) {
  if (!fixture.adminCredentials || !positiveSafeInteger(fixture.adminUserId)) {
    failures.push("Admin cleanup refused: seeded Admin identity was not captured");
    return false;
  }
  const profileReply = await cleanupRequest(win, "GET", "/api/auth/profile");
  const profile = cleanupJson<Profile>(profileReply);
  if (
    profileReply.status === 200 &&
    profile?.user?.role === "Admin" &&
    profile.user.userId === fixture.adminUserId
  ) {
    return true;
  }

  const loginReply = await cleanupRequest(win, "POST", "/api/auth/login", fixture.adminCredentials);
  checkCleanupReply(failures, "Admin cleanup login", loginReply, 200);
  if (loginReply.status !== 200 || cleanupJson<{ role?: string }>(loginReply)?.role !== "Admin") {
    return false;
  }
  const verifiedReply = await cleanupRequest(win, "GET", "/api/auth/profile");
  const verified = cleanupJson<Profile>(verifiedReply);
  if (
    verifiedReply.status !== 200 ||
    verified?.user?.role !== "Admin" ||
    verified.user.userId !== fixture.adminUserId
  ) {
    failures.push("Admin cleanup profile did not match the exact seeded Admin identity");
    return false;
  }
  return true;
}

async function recoverOwnedProduct(win: Window, failures: string[]) {
  const content = fixture.content;
  if (!content) return { state: "absent" as const };
  const bySlug = await cleanupRequest(
    win,
    "GET",
    `/api/products/getProductBySlug/${encodeURIComponent(content.productSlug)}`
  );
  if (bySlug.transportError) {
    failures.push(`Product cleanup identity read: ${bySlug.transportError}`);
    return { state: "unknown" as const };
  }
  if (bySlug.status === 200) {
    const product = cleanupJson<ProductBySlug>(bySlug);
    if (
      !product ||
      !positiveSafeInteger(product.ProductId) ||
      (fixture.productId > 0 && product.ProductId !== fixture.productId) ||
      product.productSlug !== content.productSlug ||
      product.Name !== content.productName ||
      product.Type !== content.productType
    ) {
      failures.push("Product cleanup refused: unique slug did not match exact fixture fields");
      return { state: "unknown" as const };
    }
    fixture.productId = product.ProductId;
    return { state: "present" as const, product };
  }
  if (bySlug.status !== 404) {
    failures.push(
      `Product cleanup identity read: expected HTTP 200/404, received ${bySlug.status}`
    );
    return { state: "unknown" as const };
  }
  if (fixture.productId === 0) return { state: "absent" as const };

  const listReply = await cleanupRequest(win, "GET", "/api/admin/products/all");
  if (listReply.transportError) {
    failures.push(`Product cleanup ID read: ${listReply.transportError}`);
    return { state: "unknown" as const };
  }
  if (listReply.status === 404) return { state: "absent" as const };
  const list = cleanupJson<{ data?: AdminProductRow[] }>(listReply);
  if (listReply.status !== 200 || !Array.isArray(list?.data)) {
    failures.push(`Product cleanup ID read: expected HTTP 200/404, received ${listReply.status}`);
    return { state: "unknown" as const };
  }
  const rows = list.data.filter((row) => row.ProductId === fixture.productId);
  if (rows.length === 0) return { state: "absent" as const };
  if (
    rows.length !== 1 ||
    rows[0].Name !== content.productName ||
    rows[0].Type !== content.productType
  ) {
    failures.push("Product cleanup ID recovery refused: exact ProductId fields did not match");
    return { state: "unknown" as const };
  }
  return {
    state: "present" as const,
    product: {
      ProductId: fixture.productId,
      productSlug: content.productSlug,
      Name: content.productName,
      Type: content.productType,
    },
  };
}

async function cleanupOwnedMedia(win: Window, failures: string[]) {
  if (!fixture.mediaUploadAttempted) return true;
  if (!positiveSafeInteger(fixture.productId)) {
    failures.push("ProductBlog cleanup refused: exact owner ProductId is unavailable");
    return false;
  }
  const key = exactMediaKey();
  if (fixture.mediaKey !== undefined && fixture.mediaKey !== key) {
    failures.push("ProductBlog cleanup refused: returned key did not match exact test owner path");
    return false;
  }
  const before = await readObject(win, key);
  if (before.transportError) {
    failures.push(`ProductBlog cleanup read: ${before.transportError}`);
    return false;
  }
  if (before.status === 404) return true;
  if (before.status !== 200) {
    failures.push(`ProductBlog cleanup refused: exact object read returned HTTP ${before.status}`);
    return false;
  }
  if (before.contentType !== "image/png" || before.bytes !== fixturePngBase64) {
    failures.push("ProductBlog cleanup refused: exact object bytes did not match this fixture PNG");
    return false;
  }
  const deletion = await cleanupRequest(win, "DELETE", "/api/products/productBlog/delete", {
    key,
  });
  checkCleanupReply(failures, "exact ProductBlog object cleanup", deletion, 200);
  const after = await readObject(win, key);
  if (after.transportError || after.status !== 404) {
    failures.push(
      `ProductBlog cleanup verification: expected exact object HTTP 404, received ${after.transportError ?? after.status}`
    );
    return false;
  }
  return deletion.status === 200;
}

async function cleanupOwnedProduct(win: Window, product: ProductBySlug, failures: string[]) {
  const content = fixture.content;
  if (!content) return true;
  const deletion = await cleanupRequest(win, "DELETE", `/api/admin/products/${product.ProductId}`);
  checkCleanupReply(failures, "exact Product cleanup", deletion, 200);
  const slugAfter = await cleanupRequest(
    win,
    "GET",
    `/api/products/getProductBySlug/${encodeURIComponent(content.productSlug)}`
  );
  if (slugAfter.transportError || slugAfter.status !== 404) {
    failures.push(
      `Product cleanup verification: expected exact slug HTTP 404, received ${slugAfter.transportError ?? slugAfter.status}`
    );
    return false;
  }
  const listReply = await cleanupRequest(win, "GET", "/api/admin/products/all");
  if (listReply.transportError) {
    failures.push(`Product cleanup ID verification: ${listReply.transportError}`);
    return false;
  }
  if (listReply.status === 404) return deletion.status === 200;
  const list = cleanupJson<{ data?: AdminProductRow[] }>(listReply);
  if (listReply.status !== 200 || !Array.isArray(list?.data)) {
    failures.push(`Product cleanup ID verification: unexpected HTTP ${listReply.status}`);
    return false;
  }
  if (list.data.some((row) => row.ProductId === product.ProductId)) {
    failures.push("Product cleanup verification: exact ProductId remains in the Admin list");
    return false;
  }
  return deletion.status === 200;
}

async function cleanupOwnedHierarchy(win: Window, failures: string[]) {
  const content = fixture.content;
  if (!content) return true;
  const reply = await cleanupRequest(win, "GET", "/api/categories/getAll");
  const categories = cleanupJson<CategoryRow[]>(reply);
  if (reply.transportError || reply.status !== 200 || !Array.isArray(categories)) {
    failures.push(
      `Category cleanup read: expected HTTP 200 array, received ${reply.transportError ?? reply.status}`
    );
    return false;
  }
  const matches = categories.filter(
    (category) =>
      (fixture.categoryId > 0 && category.CategoryID === fixture.categoryId) ||
      (category.Slug === content.categorySlug && category.Name === content.categoryName)
  );
  if (matches.length === 0) {
    const orphanSubcategory = categories.some((category) =>
      (category.Subcategories ?? []).some(
        (subcategory) =>
          (fixture.subcategoryId > 0 &&
            Number(subcategory.CategoryContentId) === fixture.subcategoryId) ||
          (subcategory.Slug === content.subcategorySlug &&
            subcategory.Name === content.subcategoryName)
      )
    );
    if (orphanSubcategory) failures.push("Category cleanup refused: owned subcategory is orphaned");
    return !orphanSubcategory;
  }
  if (matches.length !== 1) {
    failures.push("Category cleanup refused: fixture category identity matched multiple rows");
    return false;
  }
  const category = matches[0];
  const subcategories = category.Subcategories ?? [];
  if (
    !positiveSafeInteger(category.CategoryID) ||
    (fixture.categoryId > 0 && category.CategoryID !== fixture.categoryId) ||
    category.Name !== content.categoryName ||
    category.Slug !== content.categorySlug ||
    (subcategories.length !== 0 && subcategories.length !== 1)
  ) {
    failures.push("Category cleanup refused: exact category/subcategory ownership was not proven");
    return false;
  }
  fixture.categoryId = category.CategoryID;
  if (subcategories.length === 1) {
    const subcategory = subcategories[0];
    const subcategoryId = Number(subcategory.CategoryContentId);
    if (
      !Number.isSafeInteger(subcategoryId) ||
      subcategoryId <= 0 ||
      (fixture.subcategoryId > 0 && subcategoryId !== fixture.subcategoryId) ||
      Number(subcategory.CategoryID) !== fixture.categoryId ||
      subcategory.Name !== content.subcategoryName ||
      subcategory.Slug !== content.subcategorySlug
    ) {
      failures.push("Category cleanup refused: exact subcategory identity was not proven");
      return false;
    }
    fixture.subcategoryId = subcategoryId;
  }

  const deletion = await cleanupRequest(win, "DELETE", "/api/categories/delete", {
    categoryId: fixture.categoryId,
  });
  checkCleanupReply(failures, "exact category hierarchy cleanup", deletion, 200);
  const after = await cleanupRequest(win, "GET", "/api/categories/getAll");
  const remaining = cleanupJson<CategoryRow[]>(after);
  const remains = Array.isArray(remaining)
    ? remaining.some(
        (row) =>
          row.CategoryID === fixture.categoryId ||
          row.Slug === content.categorySlug ||
          (row.Subcategories ?? []).some(
            (subcategory) =>
              Number(subcategory.CategoryContentId) === fixture.subcategoryId ||
              subcategory.Slug === content.subcategorySlug
          )
      )
    : true;
  if (after.transportError || after.status !== 200 || !Array.isArray(remaining) || remains) {
    failures.push("Category cleanup verification: exact category or subcategory remains");
    return false;
  }
  return deletion.status === 200;
}

async function cleanupOwnedFixtures(win: Window) {
  const failures: string[] = [];
  const adminReady = await ensureAdminForCleanup(win, failures);
  if (!adminReady) return failures;

  const product = await recoverOwnedProduct(win, failures);
  if (product.state === "unknown") return failures;
  const mediaRemoved = await cleanupOwnedMedia(win, failures);
  if (!mediaRemoved) return failures;

  let productRemoved = product.state === "absent";
  if (product.state === "present") {
    productRemoved = await cleanupOwnedProduct(win, product.product, failures);
  }
  if (!productRemoved) return failures;
  await cleanupOwnedHierarchy(win, failures);
  return failures;
}

describe("API-only ProductBlog media delete authorization via browser HTTP", () => {
  beforeEach(() => {
    fixture = emptyFixture();
    appWindow = undefined;
    storageBucket = undefined;
    const appOrigin = new URL(Cypress.config("baseUrl")!);
    const appHost = appOrigin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHost = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${appHost}|${loopbackHost})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
    cy.visit("/auth/login");
    cy.window({ log: false }).then((win) => {
      appWindow = win;
      storageBucket = captureStorageBucket(win);
    });
    loginAs("admin")
      .then(() => createOwnedProduct())
      .then(() => uploadFixtureMedia());
  });

  afterEach(function () {
    if (!appWindow || !fixture.content) return;
    const originalFailure = this.currentTest?.state === "failed";
    return cy
      .then({ timeout: cleanupTimeout }, () => cleanupOwnedFixtures(appWindow!))
      .then((failures) => {
        if (failures.length === 0) return;
        const message = `ProductBlog media fixture cleanup incomplete:\n${failures.join("\n")}`;
        if (!originalFailure) throw new Error(message);
        Cypress.log({ name: "cleanup", message, consoleProps: () => ({ failures }) });
      });
  });

  it("preserves exact media for Anonymous, Public and Branch, then deletes it as Admin", () => {
    return verifyAnonymousProfile()
      .then(() => expectDeniedDelete(401, "Anonymous"))
      .then(() => loginAs("public"))
      .then(() => expectDeniedDelete(403, "Public"))
      .then(() => loginAs("branchA"))
      .then(() => expectDeniedDelete(403, "Branch"))
      .then(() => loginAs("admin"))
      .then(() => expectAdminDelete());
  });
});
