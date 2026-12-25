export {};

type RoleKey = "admin" | "public" | "branchA";
type RoleName = "Admin" | "Public" | "Branch";
type DeniedRole = "anonymous" | "public" | "branchA";
type Method = "GET" | "POST" | "PUT" | "DELETE";
type Credentials = { username: string; password: string };
type Reply = { status: number | null; bodyText: string; transportError: string | null };
type Profile = { user: { userId: number; role: string } | null };
type CategoryContent = {
  CategoryContentId: number;
  CategoryID?: number;
  Name: string;
  Slug: string;
};
type Category = {
  CategoryID: number;
  Name: string;
  Slug: string;
  Subcategories?: CategoryContent[];
  CategoryContent?: CategoryContent[];
};
type ProductSearchRow = {
  ProductId: number;
  Type: string;
  Name: string;
  productSlug: string;
  CategoryId?: number;
  CategoryContentId?: string;
  CategoryContentIds?: Array<{ CategoryContentId: number }>;
};
type ProductSearch = { data: ProductSearchRow[] };
type WarehouseProduct = {
  warehouseproductid: number;
  warehouseid: number;
  ProductId: number;
  ProductGradeId: number | null;
  quantity: number;
  Product?: { Type?: string; Name?: string };
};
type Warehouse = {
  warehouseid: number;
  name: string;
  location: string | null;
  warehouseproduct: WarehouseProduct[];
};
type AdminWarehouseList = {
  items: Array<{ warehouseid: number; name: string; location: string | null }>;
  total: number;
  page: number;
  limit: number;
};
type Fixture = {
  suffix: string;
  categoryName: string;
  categorySlug: string;
  subcategoryName: string;
  subcategorySlug: string;
  productType: string;
  productName: string;
  productSlug: string;
  warehouseName: string;
  warehouseLocation: string;
  originalQuantity: number;
  updatedQuantity: number;
  assignmentAttempts: Record<DeniedRole, number>;
  updateAttempts: Record<DeniedRole, number>;
  baselineVerified: boolean;
  adminUserId: number;
  adminCredentials: Credentials | undefined;
  categoryId: number;
  subcategoryId: number;
  productId: number;
  warehouseId: number;
  warehouseProductId: number;
};

const expectedRoles: Record<RoleKey, RoleName> = {
  admin: "Admin",
  public: "Public",
  branchA: "Branch",
};
const requestTimeout = 12_000;
const cleanupTimeout = 90_000;

let fixture: Fixture;

function makeFixture(): Fixture {
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  return {
    suffix,
    categoryName: `E2E warehouse category ${suffix}`,
    categorySlug: `e2e-wh-category-${suffix}`,
    subcategoryName: `E2E warehouse subcategory ${suffix}`,
    subcategorySlug: `e2e-wh-subcategory-${suffix}`,
    productType: `E2E warehouse product ${suffix}`,
    productName: `E2E warehouse product description ${suffix}`,
    productSlug: `e2e-wh-product-${suffix}`,
    warehouseName: `E2E legacy warehouse ${suffix}`,
    warehouseLocation: `E2E warehouse location ${suffix}`,
    originalQuantity: 5,
    updatedQuantity: 9,
    assignmentAttempts: { anonymous: 17, public: 19, branchA: 23 },
    updateAttempts: { anonymous: 71, public: 73, branchA: 79 },
    baselineVerified: false,
    adminUserId: 0,
    adminCredentials: undefined,
    categoryId: 0,
    subcategoryId: 0,
    productId: 0,
    warehouseId: 0,
    warehouseProductId: 0,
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

async function fetchJson(win: Window, method: Method, url: string, body?: unknown): Promise<Reply> {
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

function browserRequest(method: Method, url: string, body?: unknown) {
  return cy.window({ log: false }).then((win) => fetchJson(win, method, url, body));
}

function assertReply(reply: Reply, expectedStatus: number, label: string) {
  expect(reply.transportError, label + " browser HTTP transport").to.equal(null);
  expect(reply.status, label + " HTTP status; body: " + reply.bodyText).to.equal(expectedStatus);
}

function clearAuthentication() {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()));
}

function verifyProfile(role: RoleName, userId?: number) {
  return browserRequest("GET", "/api/auth/profile").then((reply) => {
    assertReply(reply, 200, role + " live profile");
    const profile = parseJson<Profile>(reply.bodyText);
    expect(profile?.user, role + " live profile user").not.to.equal(null);
    expect(profile?.user?.role, role + " seeded role").to.equal(role);
    if (userId !== undefined) {
      expect(profile?.user?.userId, role + " seeded user ID").to.equal(userId);
    }
  });
}

function verifyAnonymousProfile() {
  return clearAuthentication().then(() =>
    browserRequest("GET", "/api/auth/profile").then((reply) => {
      assertReply(reply, 200, "Anonymous live profile");
      expect(parseJson<Profile>(reply.bodyText)?.user, "Anonymous profile identity").to.equal(null);
    })
  );
}

function loginAs(role: RoleKey) {
  const expectedRole = expectedRoles[role];
  return clearAuthentication()
    .then(() => cy.task<number>("admin:user-id", role, { log: false }))
    .then((userId) =>
      cy.task<string>("admin:user-role", role, { log: false }).then((databaseRole) => {
        expect(databaseRole, role + " seeded database role").to.equal(expectedRole);
        return cy.task<Credentials>("admin:credentials", role, { log: false }).then((credentials) =>
          browserRequest("POST", "/api/auth/login", credentials).then((reply) => {
            assertReply(reply, 200, role + " browser login");
            expect(
              parseJson<{ role?: string }>(reply.bodyText)?.role,
              role + " login role"
            ).to.equal(expectedRole);
            if (role === "admin") {
              fixture.adminUserId = userId;
              fixture.adminCredentials = credentials;
            }
            return verifyProfile(expectedRole, userId);
          })
        );
      })
    );
}

function readWarehouseList(label: string) {
  return browserRequest("GET", "/api/warehouses").then((reply) => {
    assertReply(reply, 200, label + " GET /api/warehouses");
    const warehouses = parseJson<Warehouse[]>(reply.bodyText);
    expect(warehouses, label + " warehouse collection").to.be.an("array");
    return warehouses!;
  });
}

function readAdminWarehouseList(label: string) {
  return browserRequest("GET", "/api/admin/warehouses?page=1&limit=100").then((reply) => {
    assertReply(reply, 200, label + " GET /api/admin/warehouses");
    const warehouses = parseJson<AdminWarehouseList>(reply.bodyText);
    expect(warehouses?.items, label + " Admin warehouse items").to.be.an("array");
    expect(warehouses?.total, label + " Admin warehouse total").to.be.a("number");
    return warehouses!;
  });
}

function readCategories(label: string) {
  return browserRequest("GET", "/api/categories/getAll").then((reply) => {
    assertReply(reply, 200, label + " GET /api/categories/getAll");
    const categories = parseJson<Category[]>(reply.bodyText);
    expect(categories, label + " category collection").to.be.an("array");
    return categories!;
  });
}

function readProductSearch(label: string) {
  const query = encodeURIComponent(fixture.productType);
  return browserRequest("GET", "/api/admin/products?page=1&limit=100&q=" + query).then((reply) => {
    assertReply(reply, 200, label + " GET /api/admin/products");
    const results = parseJson<ProductSearch>(reply.bodyText);
    expect(results?.data, label + " product search data").to.be.an("array");
    return results!.data;
  });
}

function subcategoriesOf(category: Category) {
  return category.Subcategories ?? category.CategoryContent ?? [];
}

function expectCategoryAbsent(categories: Category[], label: string) {
  const categoryMatches = categories.filter(
    (category) => category.Name === fixture.categoryName || category.Slug === fixture.categorySlug
  );
  const subcategoryMatches = categories.flatMap((category) =>
    subcategoriesOf(category).filter(
      (subcategory) =>
        subcategory.Name === fixture.subcategoryName || subcategory.Slug === fixture.subcategorySlug
    )
  );
  expect(categoryMatches, label + " exact fixture category absence").to.have.length(0);
  expect(subcategoryMatches, label + " exact fixture subcategory absence").to.have.length(0);
}

function findExactProduct(products: ProductSearchRow[]) {
  return products.filter(
    (product) =>
      product.Type === fixture.productType &&
      product.Name === fixture.productName &&
      product.productSlug === fixture.productSlug
  );
}

function expectProductAbsent(products: ProductSearchRow[], label: string) {
  expect(findExactProduct(products), label + " exact fixture product absence").to.have.length(0);
}

function expectWarehouseState(quantity: number | null, label: string) {
  return readWarehouseList(label).then((warehouses) => {
    const matches = warehouses.filter(
      (warehouse) =>
        warehouse.name === fixture.warehouseName ||
        (fixture.warehouseId > 0 && warehouse.warehouseid === fixture.warehouseId)
    );
    expect(matches, label + " exact fixture warehouse").to.have.length(1);
    const warehouse = matches[0];
    expect(warehouse, label + " exact warehouse identity").to.include({
      warehouseid: fixture.warehouseId,
      name: fixture.warehouseName,
      location: fixture.warehouseLocation,
    });
    expect(warehouse.warehouseproduct, label + " product rows").to.be.an("array");

    if (quantity === null) {
      expect(warehouse.warehouseproduct, label + " no assigned product").to.deep.equal([]);
      return;
    }

    expect(warehouse.warehouseproduct, label + " exact assignment count").to.have.length(1);
    const row = warehouse.warehouseproduct[0];
    expect(row, label + " exact assigned product row").to.include({
      warehouseproductid: fixture.warehouseProductId,
      warehouseid: fixture.warehouseId,
      ProductId: fixture.productId,
      quantity,
    });
    expect(row.ProductGradeId, label + " ungraded product assignment").to.equal(null);
    if (row.Product) {
      expect(row.Product.Type, label + " assigned product type").to.equal(fixture.productType);
      expect(row.Product.Name, label + " assigned product name").to.equal(fixture.productName);
    }
  });
}

function expectOwnedWarehouseAbsent(
  warehouses: Array<{ warehouseid: number; name: string }>,
  label: string
) {
  const matches = warehouses.filter(
    (warehouse) =>
      warehouse.name === fixture.warehouseName ||
      (fixture.warehouseId > 0 && warehouse.warehouseid === fixture.warehouseId)
  );
  expect(matches, label + " exact fixture warehouse absence").to.have.length(0);
}

function makeWarehouseProductBody(quantity: number) {
  return {
    warehouseid: fixture.warehouseId,
    ProductId: fixture.productId,
    ProductGradeId: null,
    quantity,
  };
}

function denyAcrossRoles(
  method: "POST" | "PUT",
  url: string,
  bodyForRole: (role: DeniedRole) => unknown,
  verifyUnchanged: (label: string) => Cypress.Chainable<Warehouse[]>,
  label: string
) {
  const deniedAttempt = (role: DeniedRole, expectedStatus: 401 | 403, roleLabel: string) =>
    browserRequest(method, url, bodyForRole(role)).then((reply) => {
      assertReply(reply, expectedStatus, roleLabel + " " + label);
    });

  return verifyAnonymousProfile()
    .then(() => deniedAttempt("anonymous", 401, "Anonymous"))
    .then(() => verifyUnchanged(label + " after Anonymous denial"))
    .then(() => loginAs("public"))
    .then(() => deniedAttempt("public", 403, "Public"))
    .then(() => verifyUnchanged(label + " after Public denial"))
    .then(() => loginAs("branchA"))
    .then(() => deniedAttempt("branchA", 403, "Branch"))
    .then(() => verifyUnchanged(label + " after Branch denial"))
    .then(() => loginAs("admin"));
}

function createAdminFixtures() {
  return browserRequest("POST", "/api/categories/createCategory", {
    type: "Category",
    data: {
      name: fixture.categoryName,
      slug: fixture.categorySlug,
      available: true,
      seoTitle: fixture.categoryName,
      seoDescription: fixture.categoryName,
      seoKeywords: [fixture.suffix],
    },
  })
    .then((reply) => {
      assertReply(reply, 201, "Admin browser HTTP category create");
      const body = parseJson<{ category?: { CategoryID: number; Name: string; Slug: string } }>(
        reply.bodyText
      );
      expect(body?.category, "Admin category create response").to.include({
        Name: fixture.categoryName,
        Slug: fixture.categorySlug,
      });
      expect(positiveSafeInteger(body?.category?.CategoryID), "Admin category ID").to.equal(true);
      fixture.categoryId = body!.category!.CategoryID;
      return readCategories("Admin category create readback");
    })
    .then((categories) => {
      const matches = categories.filter(
        (category) =>
          category.Name === fixture.categoryName && category.Slug === fixture.categorySlug
      );
      expect(matches, "Admin category exact persistence").to.have.length(1);
      expect(matches[0].CategoryID, "Admin category persisted ID").to.equal(fixture.categoryId);
    })
    .then(() =>
      browserRequest("POST", "/api/categories/createSubcategory", {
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
      })
    )
    .then((reply) => {
      assertReply(reply, 200, "Admin browser HTTP subcategory create");
      const body = parseJson<{
        subcategory?: { CategoryContentId: number; CategoryID: number; Name: string; Slug: string };
      }>(reply.bodyText);
      expect(body?.subcategory, "Admin subcategory create response").to.include({
        CategoryID: fixture.categoryId,
        Name: fixture.subcategoryName,
        Slug: fixture.subcategorySlug,
      });
      expect(
        positiveSafeInteger(body?.subcategory?.CategoryContentId),
        "Admin subcategory ID"
      ).to.equal(true);
      fixture.subcategoryId = body!.subcategory!.CategoryContentId;
      return readCategories("Admin subcategory create readback");
    })
    .then((categories) => {
      const parent = categories.find((category) => category.CategoryID === fixture.categoryId);
      expect(Boolean(parent), "Admin subcategory parent persistence").to.equal(true);
      const matches = subcategoriesOf(parent ?? { CategoryID: 0, Name: "", Slug: "" }).filter(
        (subcategory) =>
          subcategory.CategoryContentId === fixture.subcategoryId &&
          subcategory.CategoryID === fixture.categoryId &&
          subcategory.Name === fixture.subcategoryName &&
          subcategory.Slug === fixture.subcategorySlug
      );
      expect(matches, "Admin subcategory exact persistence").to.have.length(1);
    })
    .then(() =>
      browserRequest("POST", "/api/admin/products/createNewProduct", {
        Type: fixture.productType,
        Slug: fixture.productSlug,
        Description: "E2E warehouse legacy product " + fixture.suffix,
        CategoryId: fixture.categoryId,
        CategoryContentId: String(fixture.subcategoryId),
        Available: true,
        Price: "0",
        Discount: "0",
        Name: fixture.productName,
        SEO_Title: fixture.productType,
        SEO_Description: fixture.productName,
      })
    )
    .then((reply) => {
      assertReply(reply, 201, "Admin browser HTTP product create");
      const product = parseJson<{ ProductId: number; Type: string; Name: string; Slug: string }>(
        reply.bodyText
      );
      expect(product, "Admin product create response").to.include({
        Type: fixture.productType,
        Name: fixture.productName,
        Slug: fixture.productSlug,
      });
      expect(positiveSafeInteger(product?.ProductId), "Admin product ID").to.equal(true);
      fixture.productId = product!.ProductId;
      return readProductSearch("Admin product create readback");
    })
    .then((products) => {
      const matches = findExactProduct(products);
      expect(matches, "Admin product exact persistence").to.have.length(1);
      expect(matches[0], "Admin product persisted ID and category").to.include({
        ProductId: fixture.productId,
        Type: fixture.productType,
        Name: fixture.productName,
        productSlug: fixture.productSlug,
        CategoryId: fixture.categoryId,
      });
      expect(
        matches[0].CategoryContentIds?.some(
          (subcategory) => subcategory.CategoryContentId === fixture.subcategoryId
        ),
        "Admin product persisted subcategory ID"
      ).to.equal(true);
    });
}

async function ensureAdminForCleanup(win: Window, failures: string[]) {
  if (!fixture.adminCredentials || !positiveSafeInteger(fixture.adminUserId)) {
    failures.push("Cleanup refused: exact seeded Admin identity is unavailable");
    return false;
  }
  const profileReply = await fetchJson(win, "GET", "/api/auth/profile");
  const profile = parseJson<Profile>(profileReply.bodyText);
  if (
    profileReply.status === 200 &&
    profile?.user?.role === "Admin" &&
    profile.user.userId === fixture.adminUserId
  ) {
    return true;
  }

  const loginReply = await fetchJson(win, "POST", "/api/auth/login", fixture.adminCredentials);
  if (
    loginReply.transportError ||
    loginReply.status !== 200 ||
    parseJson<{ role?: string }>(loginReply.bodyText)?.role !== "Admin"
  ) {
    failures.push(
      "Cleanup Admin login failed: " + (loginReply.transportError ?? loginReply.status)
    );
    return false;
  }
  const verifiedReply = await fetchJson(win, "GET", "/api/auth/profile");
  const verified = parseJson<Profile>(verifiedReply.bodyText);
  if (
    verifiedReply.status !== 200 ||
    verified?.user?.role !== "Admin" ||
    verified.user.userId !== fixture.adminUserId
  ) {
    failures.push("Cleanup profile did not match the exact seeded Admin identity");
    return false;
  }
  return true;
}

async function fetchCategoriesForCleanup(win: Window, failures: string[]) {
  const reply = await fetchJson(win, "GET", "/api/categories/getAll");
  const categories = parseJson<Category[]>(reply.bodyText);
  if (reply.transportError || reply.status !== 200 || !Array.isArray(categories)) {
    failures.push("Cleanup category read failed: " + (reply.transportError ?? reply.status));
    return null;
  }
  return categories;
}

async function recoverCategoryIds(win: Window, failures: string[]) {
  const categories = await fetchCategoriesForCleanup(win, failures);
  if (!categories) return false;
  const categoryCandidates = categories.filter(
    (category) => category.Name === fixture.categoryName || category.Slug === fixture.categorySlug
  );
  if (categoryCandidates.length > 1) {
    failures.push("Cleanup refused: category identity is not unique");
    return false;
  }
  if (categoryCandidates.length === 1) {
    const category = categoryCandidates[0];
    if (
      category.Name !== fixture.categoryName ||
      category.Slug !== fixture.categorySlug ||
      !positiveSafeInteger(category.CategoryID) ||
      (fixture.categoryId > 0 && category.CategoryID !== fixture.categoryId)
    ) {
      failures.push("Cleanup refused: category row does not match exact fixture identity");
      return false;
    }
    fixture.categoryId = category.CategoryID;
  } else if (
    fixture.categoryId > 0 &&
    categories.some((category) => category.CategoryID === fixture.categoryId)
  ) {
    failures.push("Cleanup refused: captured category ID now has a different identity");
    return false;
  }

  const allSubcategories = categories.flatMap((category) =>
    subcategoriesOf(category).map((subcategory) => ({ category, subcategory }))
  );
  const subcategoryCandidates = allSubcategories.filter(
    ({ subcategory }) =>
      subcategory.Name === fixture.subcategoryName || subcategory.Slug === fixture.subcategorySlug
  );
  if (subcategoryCandidates.length > 1) {
    failures.push("Cleanup refused: subcategory identity is not unique");
    return false;
  }
  if (subcategoryCandidates.length === 1) {
    const { category, subcategory } = subcategoryCandidates[0];
    if (
      category.CategoryID !== fixture.categoryId ||
      subcategory.Name !== fixture.subcategoryName ||
      subcategory.Slug !== fixture.subcategorySlug ||
      !positiveSafeInteger(subcategory.CategoryContentId) ||
      (fixture.subcategoryId > 0 && subcategory.CategoryContentId !== fixture.subcategoryId)
    ) {
      failures.push("Cleanup refused: subcategory row does not match exact fixture identity");
      return false;
    }
    fixture.subcategoryId = subcategory.CategoryContentId;
  } else if (
    fixture.subcategoryId > 0 &&
    allSubcategories.some(
      ({ subcategory }) => subcategory.CategoryContentId === fixture.subcategoryId
    )
  ) {
    failures.push("Cleanup refused: captured subcategory ID now has a different identity");
    return false;
  }
  return true;
}

async function findProductIdForCleanup(win: Window, failures: string[]) {
  const url = "/api/admin/products?page=1&limit=100&q=" + encodeURIComponent(fixture.productType);
  const reply = await fetchJson(win, "GET", url);
  const results = parseJson<ProductSearch>(reply.bodyText);
  if (reply.transportError || reply.status !== 200 || !Array.isArray(results?.data)) {
    failures.push("Cleanup product read failed: " + (reply.transportError ?? reply.status));
    return null;
  }
  const matches = findExactProduct(results.data);
  if (matches.length > 1) {
    failures.push("Cleanup refused: product identity is not unique");
    return null;
  }
  if (matches.length === 0) {
    if (
      fixture.productId > 0 &&
      results.data.some((product) => product.ProductId === fixture.productId)
    ) {
      failures.push("Cleanup refused: captured product ID now has a different identity");
      return null;
    }
    return 0;
  }

  const product = matches[0];
  if (
    !positiveSafeInteger(product.ProductId) ||
    (fixture.productId > 0 && product.ProductId !== fixture.productId) ||
    (fixture.categoryId > 0 && product.CategoryId !== fixture.categoryId)
  ) {
    failures.push("Cleanup refused: product row does not match exact fixture identity");
    return null;
  }
  fixture.productId = product.ProductId;
  return product.ProductId;
}

async function readWarehousesForCleanup(win: Window, failures: string[]) {
  const reply = await fetchJson(win, "GET", "/api/warehouses");
  const warehouses = parseJson<Warehouse[]>(reply.bodyText);
  if (reply.transportError || reply.status !== 200 || !Array.isArray(warehouses)) {
    failures.push("Cleanup warehouse read failed: " + (reply.transportError ?? reply.status));
    return null;
  }
  return warehouses;
}

function allowedCleanupQuantities() {
  return [
    fixture.originalQuantity,
    fixture.updatedQuantity,
    ...Object.values(fixture.assignmentAttempts),
    ...Object.values(fixture.updateAttempts),
  ];
}

async function inspectOwnedWarehouse(warehouses: Warehouse[], failures: string[]) {
  const matches = warehouses.filter(
    (warehouse) =>
      warehouse.name === fixture.warehouseName ||
      (fixture.warehouseId > 0 && warehouse.warehouseid === fixture.warehouseId)
  );
  if (matches.length === 0) return null;
  if (matches.length !== 1) {
    failures.push("Cleanup refused: exact fixture warehouse identity is ambiguous");
    return null;
  }
  const warehouse = matches[0];
  if (
    !positiveSafeInteger(warehouse.warehouseid) ||
    warehouse.name !== fixture.warehouseName ||
    warehouse.location !== fixture.warehouseLocation ||
    (fixture.warehouseId > 0 && warehouse.warehouseid !== fixture.warehouseId) ||
    !Array.isArray(warehouse.warehouseproduct)
  ) {
    failures.push("Cleanup refused: warehouse row does not prove exact fixture ownership");
    return null;
  }
  fixture.warehouseId = warehouse.warehouseid;
  if (warehouse.warehouseproduct.length > 1) {
    failures.push("Cleanup refused: warehouse contains unexpected product rows");
    return null;
  }
  if (warehouse.warehouseproduct.length === 0) return warehouse;

  const row = warehouse.warehouseproduct[0];
  if (
    !positiveSafeInteger(row.warehouseproductid) ||
    row.warehouseid !== fixture.warehouseId ||
    row.ProductId !== fixture.productId ||
    row.ProductGradeId !== null ||
    !allowedCleanupQuantities().includes(row.quantity) ||
    (fixture.warehouseProductId > 0 && row.warehouseproductid !== fixture.warehouseProductId) ||
    (row.Product?.Type !== undefined && row.Product.Type !== fixture.productType) ||
    (row.Product?.Name !== undefined && row.Product.Name !== fixture.productName)
  ) {
    failures.push("Cleanup refused: warehouse product row does not prove exact fixture ownership");
    return null;
  }
  fixture.warehouseProductId = row.warehouseproductid;
  return warehouse;
}

async function verifyNoWarehouseRows(win: Window, failures: string[]) {
  const warehouses = await readWarehousesForCleanup(win, failures);
  if (!warehouses) return false;
  if (
    warehouses.some(
      (warehouse) =>
        warehouse.name === fixture.warehouseName ||
        (fixture.warehouseId > 0 && warehouse.warehouseid === fixture.warehouseId)
    )
  ) {
    failures.push("Cleanup verification failed: exact fixture warehouse remains");
    return false;
  }
  const adminReply = await fetchJson(win, "GET", "/api/admin/warehouses?page=1&limit=100");
  const adminRows = parseJson<AdminWarehouseList>(adminReply.bodyText);
  if (
    adminReply.transportError ||
    adminReply.status !== 200 ||
    !Array.isArray(adminRows?.items) ||
    !Number.isSafeInteger(adminRows.total) ||
    adminRows.total < adminRows.items.length ||
    adminRows.items.some(
      (warehouse) =>
        warehouse.name === fixture.warehouseName ||
        (fixture.warehouseId > 0 && warehouse.warehouseid === fixture.warehouseId)
    )
  ) {
    failures.push("Cleanup verification failed: exact fixture warehouse remains in Admin list");
    return false;
  }
  return true;
}

async function cleanupOwnedFixtures(win: Window): Promise<string[]> {
  const failures: string[] = [];
  if (!fixture.baselineVerified) return failures;
  if (!(await ensureAdminForCleanup(win, failures))) return failures;
  if (!(await recoverCategoryIds(win, failures))) return failures;
  const productId = await findProductIdForCleanup(win, failures);
  if (productId === null) return failures;

  const warehouses = await readWarehousesForCleanup(win, failures);
  if (!warehouses) return failures;
  const warehouse = await inspectOwnedWarehouse(warehouses, failures);
  if (failures.length > 0) return failures;

  if (warehouse && warehouse.warehouseproduct.length === 1) {
    await fetchJson(
      win,
      "DELETE",
      `/api/admin/warehouses/${fixture.warehouseId}/products/${fixture.warehouseProductId}`
    );
    const afterProductDelete = await readWarehousesForCleanup(win, failures);
    const exactWarehouse = afterProductDelete?.filter(
      (row) => row.warehouseid === fixture.warehouseId && row.name === fixture.warehouseName
    );
    if (
      !afterProductDelete ||
      exactWarehouse?.length !== 1 ||
      exactWarehouse[0].location !== fixture.warehouseLocation ||
      !Array.isArray(exactWarehouse[0].warehouseproduct) ||
      exactWarehouse[0].warehouseproduct.length !== 0
    ) {
      failures.push("Cleanup verification failed: exact warehouse product row remains");
      return failures;
    }
  }

  if (warehouse) {
    await fetchJson(win, "DELETE", `/api/admin/warehouses/${fixture.warehouseId}`);
    if (!(await verifyNoWarehouseRows(win, failures))) return failures;
  } else if (warehouses.length === 0 && !(await verifyNoWarehouseRows(win, failures))) {
    return failures;
  }

  if (productId > 0) {
    await fetchJson(win, "DELETE", `/api/admin/products/${productId}`);
    const productReply = await fetchJson(
      win,
      "GET",
      "/api/admin/products?page=1&limit=100&q=" + encodeURIComponent(fixture.productType)
    );
    const products = parseJson<ProductSearch>(productReply.bodyText);
    if (
      productReply.transportError ||
      productReply.status !== 200 ||
      !Array.isArray(products?.data) ||
      findExactProduct(products.data).length !== 0
    ) {
      failures.push("Cleanup verification failed: exact fixture product remains");
      return failures;
    }
  }

  const beforeCategoryDelete = await fetchCategoriesForCleanup(win, failures);
  if (!beforeCategoryDelete) return failures;
  const category = beforeCategoryDelete.find((row) => row.CategoryID === fixture.categoryId);
  const subcategory = category
    ? subcategoriesOf(category).find((row) => row.CategoryContentId === fixture.subcategoryId)
    : undefined;

  if (subcategory) {
    await fetchJson(win, "DELETE", "/api/categories/delete", {
      subCategoryId: fixture.subcategoryId,
    });
    const afterSubcategoryDelete = await fetchCategoriesForCleanup(win, failures);
    if (!afterSubcategoryDelete) return failures;
    const remainingSubcategories = afterSubcategoryDelete.flatMap((row) => subcategoriesOf(row));
    if (
      remainingSubcategories.some(
        (row) =>
          row.CategoryContentId === fixture.subcategoryId ||
          row.Name === fixture.subcategoryName ||
          row.Slug === fixture.subcategorySlug
      )
    ) {
      failures.push("Cleanup verification failed: exact fixture subcategory remains");
      return failures;
    }
  }

  if (category) {
    await fetchJson(win, "DELETE", "/api/categories/delete", { categoryId: fixture.categoryId });
  }
  const afterCategoryDelete = await fetchCategoriesForCleanup(win, failures);
  if (!afterCategoryDelete) return failures;
  const categoryMatches = afterCategoryDelete.filter(
    (row) =>
      row.CategoryID === fixture.categoryId ||
      row.Name === fixture.categoryName ||
      row.Slug === fixture.categorySlug
  );
  const subcategoryMatches = afterCategoryDelete
    .flatMap((row) => subcategoriesOf(row))
    .filter(
      (row) =>
        row.CategoryContentId === fixture.subcategoryId ||
        row.Name === fixture.subcategoryName ||
        row.Slug === fixture.subcategorySlug
    );
  if (categoryMatches.length > 0 || subcategoryMatches.length > 0) {
    failures.push("Cleanup verification failed: exact fixture category data remains");
  }
  return failures;
}

describe("legacy warehouse API role authorization via browser HTTP", () => {
  beforeEach(() => {
    fixture = makeFixture();
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/\./g, "\\.");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      {
        url: new RegExp("^https?://(?!(?:" + hostPattern + "|" + loopbackHostPattern + ")(?:/|$))"),
      },
      { statusCode: 503, body: "", log: false }
    );
    return cy
      .visit("/auth/login", {
        timeout: 60_000,
        retryOnNetworkFailure: false,
        retryOnStatusCodeFailure: false,
      })
      .then(() => loginAs("admin"))
      .then(() => readWarehouseList("runner warehouse baseline"))
      .then((warehouses) => expectOwnedWarehouseAbsent(warehouses, "runner warehouse baseline"))
      .then(() => readAdminWarehouseList("Admin warehouse baseline"))
      .then((warehouses) => {
        expect(warehouses.total, "Admin warehouse count").to.be.at.least(warehouses.items.length);
        expectOwnedWarehouseAbsent(warehouses.items, "Admin warehouse baseline");
      })
      .then(() => readCategories("fresh runner category baseline"))
      .then((categories) => expectCategoryAbsent(categories, "fresh runner category baseline"))
      .then(() => readProductSearch("fresh runner product baseline"))
      .then((products) => expectProductAbsent(products, "fresh runner product baseline"))
      .then(() => {
        fixture.baselineVerified = true;
      });
  });

  afterEach(function () {
    if (!fixture.baselineVerified) return;
    const originalFailure = this.currentTest?.state === "failed";
    return cy
      .then({ timeout: cleanupTimeout }, () =>
        cy
          .window({ log: false })
          .then({ timeout: cleanupTimeout }, (win) => cleanupOwnedFixtures(win))
      )
      .then((failures) => {
        if (failures.length === 0) return;
        const message = "Warehouse fixture cleanup incomplete:\n" + failures.join("\n");
        if (!originalFailure) throw new Error(message);
        Cypress.log({ name: "cleanup", message, consoleProps: () => ({ failures }) });
      });
  });

  it("denies legacy create, assignment, and quantity update for non-admin profiles", () => {
    return createAdminFixtures()
      .then(() =>
        denyAcrossRoles(
          "POST",
          "/api/warehouses",
          () => ({ name: fixture.warehouseName, location: fixture.warehouseLocation }),
          (label) =>
            readWarehouseList(label).then((warehouses) =>
              expectOwnedWarehouseAbsent(warehouses, label)
            ),
          "legacy warehouse create"
        )
      )
      .then(() =>
        browserRequest("POST", "/api/warehouses", {
          name: fixture.warehouseName,
          location: fixture.warehouseLocation,
        })
      )
      .then((reply) => {
        assertReply(reply, 200, "Admin browser HTTP legacy warehouse create");
        const warehouse = parseJson<Warehouse>(reply.bodyText);
        expect(warehouse, "Admin legacy warehouse create response").to.include({
          name: fixture.warehouseName,
          location: fixture.warehouseLocation,
        });
        expect(positiveSafeInteger(warehouse?.warehouseid), "Admin legacy warehouse ID").to.equal(
          true
        );
        fixture.warehouseId = warehouse!.warehouseid;
        expect(
          warehouse?.warehouseproduct === undefined,
          "new warehouse starts without products"
        ).to.equal(true);
        return readWarehouseList("Admin legacy warehouse create readback");
      })
      .then((warehouses) => {
        const matches = warehouses.filter(
          (warehouse) => warehouse.warehouseid === fixture.warehouseId
        );
        expect(matches, "Admin exact warehouse create").to.have.length(1);
        expect(matches[0], "Admin warehouse create persisted identity").to.include({
          warehouseid: fixture.warehouseId,
          name: fixture.warehouseName,
          location: fixture.warehouseLocation,
        });
        expect(
          matches[0].warehouseproduct,
          "Admin warehouse has no initial products"
        ).to.deep.equal([]);
      })
      .then(() =>
        denyAcrossRoles(
          "POST",
          "/api/warehouses/products",
          (role) => makeWarehouseProductBody(fixture.assignmentAttempts[role]),
          (label) => expectWarehouseState(null, label),
          "legacy warehouse product assignment"
        )
      )
      .then(() =>
        browserRequest(
          "POST",
          "/api/warehouses/products",
          makeWarehouseProductBody(fixture.originalQuantity)
        )
      )
      .then((reply) => {
        assertReply(reply, 200, "Admin browser HTTP legacy product assignment");
        const productRow = parseJson<WarehouseProduct>(reply.bodyText);
        expect(productRow, "Admin legacy assignment response").to.include({
          warehouseid: fixture.warehouseId,
          ProductId: fixture.productId,
          ProductGradeId: null,
          quantity: fixture.originalQuantity,
        });
        expect(
          positiveSafeInteger(productRow?.warehouseproductid),
          "Admin warehouse product row ID"
        ).to.equal(true);
        fixture.warehouseProductId = productRow!.warehouseproductid;
        return expectWarehouseState(
          fixture.originalQuantity,
          "Admin legacy product assignment readback"
        );
      })
      .then(() =>
        denyAcrossRoles(
          "PUT",
          "/api/warehouses/products",
          (role) => ({
            warehouseproductid: fixture.warehouseProductId,
            quantity: fixture.updateAttempts[role],
          }),
          (label) => expectWarehouseState(fixture.originalQuantity, label),
          "legacy warehouse product quantity update"
        )
      )
      .then(() =>
        browserRequest("PUT", "/api/warehouses/products", {
          warehouseproductid: fixture.warehouseProductId,
          quantity: fixture.updatedQuantity,
        })
      )
      .then((reply) => {
        assertReply(reply, 200, "Admin browser HTTP legacy product quantity update");
        const productRow = parseJson<WarehouseProduct>(reply.bodyText);
        expect(productRow, "Admin legacy quantity update response").to.include({
          warehouseproductid: fixture.warehouseProductId,
          warehouseid: fixture.warehouseId,
          ProductId: fixture.productId,
          quantity: fixture.updatedQuantity,
        });
        return expectWarehouseState(
          fixture.updatedQuantity,
          "Admin legacy product quantity update readback"
        );
      });
  });
});
