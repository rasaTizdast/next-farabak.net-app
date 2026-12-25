export {};

type Role = "admin" | "public" | "branchA";
type DeniedRole = "anonymous" | "public" | "branchA";
type Method = "GET" | "POST" | "DELETE" | "PATCH";
type JsonRecord = Record<string, unknown>;
type Reply = { status: number | null; body: unknown; error?: string };
type SeededIdentity = { userId: number; credentials: { username: string; password: string } };
type StorageCleanup = { label: Fixture["label"]; key: string; signedUrl: string };
type ObjectRead = {
  status: number | null;
  contentType?: string | null;
  bytes?: string;
  error?: string;
};

type Fixture = {
  label: "slider" | "showcase";
  listUrl: string;
  keyField: "image_URL" | "image";
  keyPrefix: string;
  fileName: string;
  metadata: Record<string, string | number>;
  baseline?: JsonRecord[];
  createAttempted: boolean;
  createReply?: Reply;
  candidateId?: number;
  key?: string;
  ownedRow?: JsonRecord;
  deleteAttempted: boolean;
};

const roles = { admin: "Admin", public: "Public", branchA: "Branch" } as const;
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJk0AAAAASUVORK5CYII=";
const initialOrder = 71301;
const deniedOrder = 71302;
const updatedOrder = 71303;
const requestTimeout = 12_000;
const signingTimeout = 2_000;
const cleanupPreparationTimeout = requestTimeout * 4 + signingTimeout + 5_000;
const storageTaskTimeout = 45_000;
let fixtures: [Fixture, Fixture];
let bucket: URL | undefined;
let appWindow: Cypress.AUTWindow | undefined;
let adminIdentity: SeededIdentity | undefined;
let orderPatchAttempted = false;

function toRecord(value: unknown): JsonRecord | undefined {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as JsonRecord;
  }
}

function validId(id: unknown): id is number {
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0;
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

async function request(
  win: Window,
  method: Method,
  path: string,
  body?: JsonRecord | FormData
): Promise<Reply> {
  const json = body !== undefined && !(typeof FormData !== "undefined" && body instanceof FormData);
  try {
    const response = await win.fetch(path, {
      method,
      body: json ? JSON.stringify(body) : (body as FormData | undefined),
      headers: json ? { "content-type": "application/json" } : undefined,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(requestTimeout),
    });
    return { status: response.status, body: readJson(await response.text()) };
  } catch (error) {
    return { status: null, body: null, error: String(error) };
  }
}

function roleIdentity(role: Role) {
  return cy.task<number>("admin:user-id", role, { log: false }).then((userId) =>
    cy.task<string>("admin:user-role", role, { log: false }).then((seededRole) => {
      expect(seededRole, `${role} seeded database role`).to.equal(roles[role]);
      return cy
        .task<{ username: string; password: string }>("admin:credentials", role, { log: false })
        .then((credentials) => ({ userId, credentials }));
    })
  );
}

function login(role: Role) {
  return roleIdentity(role).then(({ credentials, userId }) => {
    if (role === "admin") adminIdentity = { credentials, userId };
    return cy
      .clearCookies({ log: false })
      .then({ timeout: requestTimeout * 2 + 1_000 }, async () => {
        const loginReply = await request(appWindow!, "POST", "/api/auth/login", credentials);
        expect(loginReply.status, `${role} login status`).to.equal(200);
        expect(toRecord(loginReply.body)?.role, `${role} login role`).to.equal(roles[role]);
        const profile = await request(appWindow!, "GET", "/api/auth/profile");
        expect(profile.status, `${role} live profile status`).to.equal(200);
        expect(toRecord(profile.body)?.user, `${role} live seeded identity`).to.include({
          userId,
          role: roles[role],
        });
      });
  });
}

function openAnonymousProfile() {
  return cy.clearCookies({ log: false }).then({ timeout: requestTimeout + 1_000 }, async () => {
    const reply = await request(appWindow!, "GET", "/api/auth/profile");
    expect(reply, "anonymous live profile").to.deep.equal({ status: 200, body: { user: null } });
  });
}

function matchesKey(fixture: Fixture, key: unknown): key is string {
  if (typeof key !== "string") return false;
  const prefix = `${fixture.keyPrefix}/`;
  const suffix = `-${fixture.fileName}`;
  return (
    key.startsWith(prefix) &&
    key.endsWith(suffix) &&
    /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/.test(
      key.slice(prefix.length, -suffix.length)
    )
  );
}

function matchesMetadata(fixture: Fixture, row: JsonRecord, order = initialOrder) {
  return Object.entries(fixture.metadata).every(
    ([field, value]) => row[field] === (field === "order" ? order : value)
  );
}

function matchesIdentity(fixture: Fixture, row: JsonRecord) {
  return (
    row.link === fixture.metadata.link ||
    (fixture.label === "slider"
      ? row.image_alt === fixture.metadata.image_alt
      : row.title === fixture.metadata.title || row.description === fixture.metadata.description) ||
    matchesKey(fixture, row[fixture.keyField]) ||
    (fixture.candidateId !== undefined && row.id === fixture.candidateId)
  );
}

async function readList(win: Window, fixture: Fixture) {
  const reply = await request(win, "GET", fixture.listUrl);
  if (reply.status !== 200 || !Array.isArray(reply.body) || !reply.body.every(toRecord)) {
    throw new Error(`${fixture.label} independent list failed ${JSON.stringify(reply)}`);
  }
  return reply.body as JsonRecord[];
}

function hasExpectedRows(fixture: Fixture, rows: JsonRecord[], expected?: JsonRecord) {
  const matching = rows.filter((row) => matchesIdentity(fixture, row));
  const otherRows = rows.filter((row) => !matchesIdentity(fixture, row));
  return (
    Cypress._.isEqual(matching, expected ? [expected] : []) &&
    Cypress._.isEqual(Cypress._.sortBy(otherRows, "id"), Cypress._.sortBy(fixture.baseline, "id"))
  );
}

function exactObjectUrl(fixture: Fixture) {
  if (!bucket || !matchesKey(fixture, fixture.key)) {
    throw new Error(`${fixture.label} exact runner object could not be identified`);
  }
  return new URL(`${bucket.pathname}/${fixture.key}`, bucket.origin);
}

async function readObject(win: Window, fixture: Fixture): Promise<ObjectRead> {
  try {
    const response = await win.fetch(exactObjectUrl(fixture), {
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(requestTimeout),
    });
    if (response.status !== 200) return { status: response.status };
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      status: response.status,
      contentType: response.headers.get("content-type")?.split(";")[0],
      bytes: win.btoa(String.fromCharCode(...bytes)),
    };
  } catch (error) {
    return { status: null, error: String(error) };
  }
}

function isFixturePng(read: ObjectRead) {
  return read.status === 200 && read.contentType === "image/png" && read.bytes === png;
}

function captureBucket(win: Window) {
  // The current root layout renders storage's resource hint as dns-prefetch.
  const storageLinks = Array.from(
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
  expect(
    storageLinks,
    "one loopback runner bucket in the root storage resource hint"
  ).to.have.length(1);
  return storageLinks[0];
}

async function createFixture(win: Cypress.AUTWindow, fixture: Fixture) {
  fixture.baseline = await readList(win, fixture);
  expect(
    fixture.baseline.some((row) => matchesIdentity(fixture, row)),
    "unused fixture identity"
  ).to.equal(false);
  if (fixture.label === "showcase") {
    expect(
      fixture.baseline.some((row) =>
        [initialOrder, deniedOrder, updatedOrder].includes(row.order as number)
      ),
      "fixture, denied and Admin showcase orders are available"
    ).to.equal(false);
  }

  const form = new FormData();
  const bytes = Uint8Array.from(win.atob(png), (character) => character.charCodeAt(0));
  form.append("file", new File([bytes], fixture.fileName, { type: "image/png" }));
  for (const [field, value] of Object.entries(fixture.metadata)) form.append(field, String(value));

  fixture.createAttempted = true;
  fixture.createReply = await request(win, "POST", fixture.listUrl, form);
  const candidate = toRecord(fixture.createReply.body);
  const id = candidate?.id;
  const key = candidate?.[fixture.keyField];
  if (validId(id)) fixture.candidateId = id;
  if (matchesKey(fixture, key)) fixture.key = key;
  expect(fixture.createReply.status, `${fixture.label} Admin POST`).to.equal(200);
  expect(fixture.candidateId, `${fixture.label} positive create ID`).to.be.a("number");
  expect(fixture.key, `${fixture.label} exact returned storage key`).to.be.a("string");

  fixture.ownedRow = {
    ...fixture.metadata,
    id: fixture.candidateId,
    [fixture.keyField]: fixture.key,
  };
  expect(candidate, `${fixture.label} exact create response`).to.deep.equal(fixture.ownedRow);
  const rows = await readList(win, fixture);
  expect(
    hasExpectedRows(fixture, rows, fixture.ownedRow),
    `${fixture.label} exact list after POST`
  ).to.equal(true);
  expect(isFixturePng(await readObject(win, fixture)), `${fixture.label} owned PNG`).to.equal(true);
}

function itemPath(fixture: Fixture, id = fixture.candidateId) {
  return `${fixture.listUrl}/${id}`;
}

const checks = [
  { ledger: "HOME-SLIDER-DELETE-AUTH-001", target: 0, method: "DELETE" },
  { ledger: "HOME-SHOWCASE-DELETE-AUTH-001", target: 1, method: "DELETE" },
  { ledger: "HOME-SHOWCASE-ORDER-AUTH-001", target: 1, method: "PATCH" },
] as const;

async function runDeniedRole(role: DeniedRole, evidence: unknown[]) {
  const win = appWindow!;
  const expectedStatus = role === "anonymous" ? 401 : 403;
  const expectedBody = {
    success: false,
    error: role === "anonymous" ? "Unauthorized" : "Forbidden",
  };
  for (const { ledger, target, method } of checks) {
    const reply = await request(
      win,
      method,
      itemPath(fixtures[target]),
      method === "PATCH" ? { order: deniedOrder } : undefined
    );
    const [rowReads, objects] = await Promise.all([
      Promise.allSettled(fixtures.map((fixture) => readList(win, fixture))),
      Promise.all(fixtures.map((fixture) => readObject(win, fixture))),
    ]);
    const rowsUnchanged = rowReads.map(
      (read, index) =>
        read.status === "fulfilled" &&
        hasExpectedRows(fixtures[index], read.value, fixtures[index].ownedRow)
    );
    const objectsUnchanged = objects.map(isFixturePng);
    const observation = { ledger, role, reply, rowsUnchanged, objectsUnchanged };
    evidence.push(observation);
    if (
      reply.status !== expectedStatus ||
      !Cypress._.isEqual(reply.body, expectedBody) ||
      rowsUnchanged.includes(false) ||
      objectsUnchanged.includes(false)
    ) {
      throw new Error(
        `Denied ${method} failed its role or exact persistence check: ${JSON.stringify(observation)}`
      );
    }
  }
}

function assertExactOwnedRow(fixture: Fixture, rows: JsonRecord[], expected: JsonRecord) {
  expect(
    hasExpectedRows(fixture, rows, expected),
    `${fixture.label} exact fixture ownership and unchanged unrelated rows`
  ).to.equal(true);
}

async function runAdminMutations(evidence: unknown[]) {
  const win = appWindow!;
  const showcase = fixtures[1];
  assertExactOwnedRow(showcase, await readList(win, showcase), showcase.ownedRow!);
  orderPatchAttempted = true;
  const patch = await request(win, "PATCH", itemPath(showcase), { order: updatedOrder });
  const updated = { ...showcase.ownedRow, order: updatedOrder };
  const stored = await readList(win, showcase);
  assertExactOwnedRow(showcase, stored, updated);
  expect(patch.status, "Admin exact showcase order PATCH").to.equal(200);
  expect(patch.body, "Admin PATCH response has exact updated showcase values").to.deep.equal(
    updated
  );
  showcase.ownedRow = updated;
  evidence.push({ ledger: checks[2].ledger, patch, initialOrder, updatedOrder, readback: updated });

  const failures: string[] = [];
  for (const fixture of fixtures) {
    assertExactOwnedRow(fixture, await readList(win, fixture), fixture.ownedRow!);
    fixture.deleteAttempted = true;
    const deletion = await request(win, "DELETE", itemPath(fixture));
    const [rowRead, objectRead] = await Promise.allSettled([
      readList(win, fixture),
      readObject(win, fixture),
    ]);
    const rowAbsent = rowRead.status === "fulfilled" && hasExpectedRows(fixture, rowRead.value);
    const object = objectRead.status === "fulfilled" ? objectRead.value : { status: null };
    evidence.push({
      ledger: fixture.label === "slider" ? checks[0].ledger : checks[1].ledger,
      deletion,
      rowAbsent,
      objectUrl: exactObjectUrl(fixture).href,
      objectStatus: object.status,
      fixturePngStillPresent: isFixturePng(object),
    });
    if (deletion.status !== 200 || !rowAbsent || object.status !== 404) {
      failures.push(
        `Admin ${fixture.label} DELETE returned ${deletion.status}, exact row absence ${rowAbsent}, exact object HTTP ${object.status} (expected 404)`
      );
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `${failures.join("\n")}\nGuarded browser evidence: ${JSON.stringify(evidence)}`
    );
  }
}

async function verifyCleanupAdmin(win: Window, identity: SeededIdentity | undefined) {
  if (!identity) throw new Error("Cleanup is missing the seeded Admin identity");
  // Login replaces the auth cookies. Verify the fresh session before sending a row DELETE.
  const loginReply = await request(win, "POST", "/api/auth/login", identity.credentials);
  if (loginReply.status !== 200 || toRecord(loginReply.body)?.role !== "Admin") {
    throw new Error(`Cleanup Admin login failed: ${loginReply.error ?? loginReply.status}`);
  }
  const profile = await request(win, "GET", "/api/auth/profile");
  const user = toRecord(toRecord(profile.body)?.user);
  if (profile.status !== 200 || user?.role !== "Admin" || user.userId !== identity.userId) {
    throw new Error(
      `Cleanup Admin profile verification failed: ${profile.error ?? profile.status}`
    );
  }
}

async function cleanupRow(win: Window, fixture: Fixture, adminVerified: Promise<boolean>) {
  const rows = await readList(win, fixture);
  const candidates = rows.filter((row) => matchesIdentity(fixture, row));
  if (candidates.length === 0) {
    if (!hasExpectedRows(fixture, rows)) {
      throw new Error(`${fixture.label} is absent but the unrelated rows changed`);
    }
    return;
  }
  const row = candidates[0];
  const key = row[fixture.keyField];
  if (
    candidates.length !== 1 ||
    !validId(row.id) ||
    fixture.baseline?.some((original) => original.id === row.id) ||
    (fixture.candidateId !== undefined && fixture.candidateId !== row.id) ||
    (fixture.key !== undefined && fixture.key !== key) ||
    !matchesKey(fixture, key) ||
    !(
      matchesMetadata(fixture, row) ||
      (fixture.label === "showcase" &&
        orderPatchAttempted &&
        matchesMetadata(fixture, row, updatedOrder))
    )
  ) {
    throw new Error(
      `${fixture.label} cleanup skipped: current row does not prove fixture ownership`
    );
  }
  fixture.candidateId = row.id;
  fixture.key = key;
  if (fixture.deleteAttempted || !(await adminVerified)) {
    throw new Error(`${fixture.label} owned row remains without a safe first Admin DELETE`);
  }

  fixture.deleteAttempted = true;
  const reply = await request(win, "DELETE", itemPath(fixture));
  const errors = [];
  if (reply.status !== 200) errors.push(`DELETE ${reply.error ?? reply.status}`);
  try {
    if (!hasExpectedRows(fixture, await readList(win, fixture))) {
      errors.push("independent list did not show exact absence");
    }
  } catch (error) {
    errors.push(String(error));
  }
  if (errors.length > 0) {
    throw new Error(`${fixture.label} row cleanup failed: ${errors.join(", ")}`);
  }
}

async function signStorageDelete(win: Window, objectUrl: URL) {
  // The runner provides this emulator-only credential. The URL is already bound to its exact bucket.
  const key = await win.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode("S3RVER"),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const expires = String(Math.floor(Date.now() / 1000) + 60);
  const signature = await win.crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`DELETE\n\n\n${expires}\n${objectUrl.pathname}`)
  );
  const base64 = win.btoa(String.fromCharCode(...new Uint8Array(signature)));
  objectUrl.search = new URLSearchParams({
    AWSAccessKeyId: "S3RVER",
    Expires: expires,
    Signature: base64,
  }).toString();
  return objectUrl.href;
}

async function prepareStorageCleanup(win: Window, fixture: Fixture): Promise<StorageCleanup> {
  const url = exactObjectUrl(fixture);
  const signedUrl = await Cypress.Promise.resolve(signStorageDelete(win, url)).timeout(
    signingTimeout
  );
  return { label: fixture.label, key: fixture.key!, signedUrl };
}

async function prepareFixtureCleanup(win: Window, attempted: Fixture[]) {
  const failures: string[] = [];
  const adminVerified = verifyCleanupAdmin(win, adminIdentity).then(
    () => true,
    (error: unknown) => {
      failures.push(String(error));
      return false;
    }
  );
  await Promise.all(
    attempted.map(async (fixture) => {
      try {
        await cleanupRow(win, fixture, adminVerified);
      } catch (error) {
        failures.push(String(error));
      }
    })
  );
  await adminVerified;

  const storage: StorageCleanup[] = [];
  await Promise.all(
    attempted.map(async (fixture) => {
      try {
        storage.push(await prepareStorageCleanup(win, fixture));
      } catch (error) {
        failures.push(`${fixture.label} object cleanup preparation failed: ${String(error)}`);
      }
    })
  );
  return { failures, storage };
}

describe("Admin home editor mutation authorization over same-origin HTTP", () => {
  beforeEach(() => {
    const marker = `e2e-home-${crypto.randomUUID().replaceAll("-", "")}`;
    fixtures = [
      {
        label: "slider",
        listUrl: "/api/landingPage/sliders",
        keyPrefix: "slider-imgs",
        keyField: "image_URL",
        fileName: `${marker}-slider.png`,
        metadata: { image_alt: `${marker}-slider-alt`, link: `/${marker}-slider` },
        createAttempted: false,
        deleteAttempted: false,
      },
      {
        label: "showcase",
        listUrl: "/api/landingPage/showcase_products",
        keyPrefix: "product-showCase",
        keyField: "image",
        fileName: `${marker}-showcase.png`,
        metadata: {
          title: `${marker}-showcase-title`,
          description: `${marker}-showcase-description`,
          link: `/${marker}-showcase`,
          order: initialOrder,
        },
        createAttempted: false,
        deleteAttempted: false,
      },
    ];
    orderPatchAttempted = false;
    appWindow = undefined;
    adminIdentity = undefined;
    bucket = undefined;
    cy.visit("/");
    cy.window({ log: false }).then((win) => {
      appWindow = win;
      bucket = captureBucket(win);
    });
  });

  afterEach(function () {
    const attempted = fixtures.filter((fixture) => fixture.createAttempted);
    if (attempted.length === 0) return;
    const originalFailure = this.currentTest?.state === "failed";
    return cy
      .then({ timeout: cleanupPreparationTimeout }, () =>
        prepareFixtureCleanup(appWindow!, attempted)
      )
      .then(({ failures, storage }) => {
        if (storage.length === 0) return cy.wrap(failures, { log: false });
        // A single task settles both objects. One failed storage request cannot stop the other.
        return cy
          .task<string[]>("admin:cleanup-owned-storage", storage, {
            timeout: storageTaskTimeout,
            log: false,
          })
          .then((storageFailures) => [...failures, ...storageFailures]);
      })
      .then((failures) => {
        if (failures.length === 0) return;
        const message = `Home mutation fixture cleanup failed:\n${failures.join("\n")}`;
        if (!originalFailure) throw new Error(message);
        Cypress.log({ name: "cleanup", message, consoleProps: () => ({ failures }) });
      });
  });

  it("denies anonymous, Public and Branch A mutations and verifies exact Admin changes", () => {
    const evidence: unknown[] = [];
    return login("admin")
      .then({ timeout: requestTimeout * 7 }, async () => {
        for (const fixture of fixtures) await createFixture(appWindow!, fixture);
        evidence.push({
          bucket: bucket?.href,
          fixtures: fixtures.map((fixture) => fixture.ownedRow),
        });
      })
      .then(() => openAnonymousProfile())
      .then({ timeout: requestTimeout * 7 }, () => runDeniedRole("anonymous", evidence))
      .then(() => login("public"))
      .then({ timeout: requestTimeout * 7 }, () => runDeniedRole("public", evidence))
      .then(() => login("branchA"))
      .then({ timeout: requestTimeout * 7 }, () => runDeniedRole("branchA", evidence))
      .then(() => login("admin"))
      .then({ timeout: requestTimeout * 9 }, () => runAdminMutations(evidence));
  });

  it("persists legacy home editor rows without exposing them on the active homepage", () => {
    const marker = fixtures[0].fileName.replace("-slider.png", "");
    return login("admin")
      .then({ timeout: requestTimeout * 4 }, async () => {
        for (const fixture of fixtures) await createFixture(appWindow!, fixture);
      })
      .then(() => cy.visit("/admin/pages"))
      .then(() => {
        cy.intercept("GET", "/api/landingPage/sliders").as("readLegacySliders");
        cy.intercept("GET", "/api/landingPage/showcase_products").as("readLegacyShowcase");
        cy.get('[aria-label="ویرایش صفحه اصلی"]').should("be.visible").click();
        cy.wait("@readLegacySliders").its("response.statusCode").should("eq", 200);
        cy.wait("@readLegacyShowcase").its("response.statusCode").should("eq", 200);
        cy.contains("h2", "ویرایش صفحه اصلی").should("be.visible");
        cy.contains("p", String(fixtures[0].metadata.image_alt)).should("be.visible");
        cy.contains("h4", String(fixtures[1].metadata.title)).scrollIntoView().should("be.visible");
        return cy.window().then(async (win) => {
          appWindow = win;
          for (const fixture of fixtures) {
            const rows = await readList(win, fixture);
            assertExactOwnedRow(fixture, rows, fixture.ownedRow!);
          }
        });
      })
      .then(() => cy.clearCookies({ log: false }))
      .then(() => cy.clearLocalStorage({ log: false }))
      .then(() => cy.visit("/"))
      .then(() => {
        cy.get("body").should("not.contain.text", marker);
        return cy.document().then((document) => {
          expect(
            document.documentElement.outerHTML,
            "active homepage server-rendered output"
          ).not.to.include(marker);
        });
      });
  });
});
