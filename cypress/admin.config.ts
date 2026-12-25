import { createHmac, randomUUID } from "node:crypto";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

import bcrypt from "bcryptjs";
import { defineConfig } from "cypress";
import { SignJWT } from "jose";

import { openOwnedDatabase } from "../scripts/admin-e2e/owned-db.mjs";

type Account = {
  username: string;
  password: string;
  phoneNumber: string;
  userId: number;
  passwordId: number;
  passwordIds: number[];
  branchIds: number[];
};
type WarrantyOwnershipFixture = {
  warrantyId: number;
  invoiceDetailId: number;
  invoiceId: number;
  productId: number;
  branchId: number;
  transferTargetBranchId: number;
  branchAStockId: number;
  branchBStockId: number;
  userId: number;
  warrantyCode: string;
};
type WarrantyCreateOwnershipFixture = {
  warrantyId: number;
  invoiceDetailId: number;
  invoiceId: number;
  productId: number;
  branchAId: number;
  branchBId: number;
  branchAUserId: number;
  branchBUserId: number;
  warrantyCode: string;
  attemptedWarrantyCode: string;
};
type WarrantyExpiryEntry = {
  product: { id: number; name: string };
  invoice: { id: number; fullname: string; userId: number };
  invoiceDetail: { id: number; invoiceId: number; productId: number; quantity: number };
  warranty: {
    id: number;
    code: string;
    branchId: number;
    userId: number;
    productId: number;
    invoiceDetailId: number;
    startDate: string;
    expiryDate: string;
    status: "Active";
  };
};
type WarrantyExpiryFixture = {
  suffix: string;
  branchA: WarrantyExpiryEntry;
  branchB: WarrantyExpiryEntry;
};
type Manifest = {
  appOrigin: string;
  storageOrigin: string;
  jwtSecret: string;
  database: {
    databaseUrl: string;
    port: string;
    runId: string;
    workerId: string;
    dataDirectory: string;
  };
  accounts: Record<string, Account>;
  testComments?: Array<{ id: number; blogId: number; body: string; parentId: number | null }>;
  warrantyOwnershipFixture?: WarrantyOwnershipFixture;
  warrantyCreateOwnershipFixture?: WarrantyCreateOwnershipFixture;
  warrantyExpiryFixture?: WarrantyExpiryFixture;
};

const homeCleanupTimeout = 12_000;
const homeFixturePng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJk0AAAAASUVORK5CYII=",
  "base64"
);
const homeFixtureKeyPattern =
  /^(slider-imgs|product-showCase)\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}-e2e-home-[a-f0-9]{32}-(slider|showcase)\.png$/;

export function validateHomeStorageCleanup(
  input: unknown,
  bucketName: string,
  storageOrigin: string
) {
  const runnerStorage = new URL(storageOrigin);
  if (
    runnerStorage.protocol !== "http:" ||
    runnerStorage.hostname !== "127.0.0.1" ||
    !runnerStorage.port ||
    runnerStorage.origin !== storageOrigin
  ) {
    throw new Error("The manifest must provide a literal HTTP loopback storage origin");
  }
  if (!input || typeof input !== "object") throw new Error("Missing exact fixture object");
  const { signedUrl, key, label } = input as Record<string, unknown>;
  if (typeof signedUrl !== "string" || typeof key !== "string") {
    throw new Error("Missing exact signed object URL or key");
  }
  const keyMatch = homeFixtureKeyPattern.exec(key);
  if (
    !keyMatch ||
    (label !== "slider" && label !== "showcase") ||
    keyMatch[1] !== (label === "slider" ? "slider-imgs" : "product-showCase") ||
    keyMatch[2] !== label
  ) {
    throw new Error("Object key does not identify a home mutation fixture");
  }

  const url = new URL(signedUrl);
  const expires = url.searchParams.get("Expires");
  const secondsRemaining = Number(expires) - Math.floor(Date.now() / 1000);
  if (
    url.origin !== storageOrigin ||
    url.username ||
    url.password ||
    url.hash ||
    url.pathname !== `/${bucketName}/${key}` ||
    url.searchParams.size !== 3 ||
    url.searchParams.get("AWSAccessKeyId") !== "S3RVER" ||
    !expires ||
    !/^\d{10}$/.test(expires) ||
    secondsRemaining <= 0 ||
    secondsRemaining > 60
  ) {
    throw new Error(
      "Signed object URL does not match the manifest's storage origin, bucket and key"
    );
  }

  const signature = createHmac("sha1", "S3RVER")
    .update(`DELETE\n\n\n${expires}\n${url.pathname}`)
    .digest("base64");
  if (url.searchParams.get("Signature") !== signature) {
    throw new Error("Signature does not match the exact object DELETE");
  }
  return { label, signedUrl: url, objectUrl: new URL(url.pathname, url.origin) };
}

function requestHomeStorage(url: URL, method: "GET" | "DELETE") {
  return fetch(url, {
    method,
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    signal: AbortSignal.timeout(homeCleanupTimeout),
  });
}

async function removeHomeFixtureObject(
  target: ReturnType<typeof validateHomeStorageCleanup>
): Promise<void> {
  const before = await requestHomeStorage(target.objectUrl, "GET");
  if (before.status === 404) {
    await before.body?.cancel();
    return;
  }
  if (
    before.status !== 200 ||
    before.headers.get("content-type")?.split(";")[0] !== "image/png" ||
    before.headers.get("content-length") !== String(homeFixturePng.length)
  ) {
    await before.body?.cancel();
    throw new Error(`object HTTP ${before.status} did not prove the fixture's PNG type and length`);
  }
  if (!Buffer.from(await before.arrayBuffer()).equals(homeFixturePng)) {
    throw new Error("object bytes do not match the fixture PNG");
  }

  const failures: string[] = [];
  try {
    const deletion = await requestHomeStorage(target.signedUrl, "DELETE");
    if (deletion.status !== 204) failures.push(`signed DELETE HTTP ${deletion.status}`);
    await deletion.body?.cancel();
  } catch (error) {
    failures.push(`signed DELETE transport failed (${String(error)})`);
  }
  try {
    const after = await requestHomeStorage(target.objectUrl, "GET");
    if (after.status !== 404) failures.push(`independent GET returned HTTP ${after.status}`);
    await after.body?.cancel();
  } catch (error) {
    failures.push(`independent GET failed (${String(error)})`);
  }
  if (failures.length > 0) throw new Error(failures.join(", "));
}

async function cleanupOwnedHomeStorage(input: unknown, manifest: Manifest) {
  if (!Array.isArray(input) || input.length > 2) {
    return ["Storage cleanup requires at most the two exact fixture objects"];
  }
  const { runId, workerId } = manifest.database;
  if (!/^[a-f0-9]{24}$/.test(runId) || !/^[a-z0-9]{1,12}$/.test(workerId)) {
    return ["Storage cleanup requires a valid manifest-owned worker identity"];
  }
  const bucketName = `farabak-admin-test-${runId}-${workerId}`;
  const labels = new Set<string>();
  const results = await Promise.all(
    input.map(async (candidate, index) => {
      let label = `Object ${index + 1}`;
      try {
        const target = validateHomeStorageCleanup(candidate, bucketName, manifest.storageOrigin);
        label = target.label;
        if (labels.has(label)) throw new Error("duplicate fixture request");
        labels.add(label);
        await removeHomeFixtureObject(target);
      } catch (error) {
        return `${label} storage cleanup failed: ${String(error)}`;
      }
      return null;
    })
  );
  return results.filter((result): result is string => result !== null);
}

function createPostCommitDropProxy(appOrigin: string) {
  const forwardedSlugs = new Set<string>();
  return createServer((incoming, outgoing) => {
    void (async () => {
      if (incoming.method !== "POST" || incoming.url !== "/drop-after-commit") {
        outgoing.writeHead(404, { connection: "close" }).end();
        return;
      }

      const chunks: Buffer[] = [];
      for await (const chunk of incoming) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        if (chunks.reduce((size, current) => size + current.length, 0) > 1024 * 1024) {
          outgoing.writeHead(413, { connection: "close" }).end();
          return;
        }
      }

      const body = Buffer.concat(chunks);
      let payload: unknown;
      try {
        payload = JSON.parse(body.toString("utf8"));
      } catch {
        outgoing.writeHead(400, { connection: "close" }).end();
        return;
      }
      const slug =
        payload && typeof payload === "object" && "Slug" in payload
          ? (payload as { Slug?: unknown }).Slug
          : undefined;
      if (typeof slug !== "string" || !/^e2enetworkdrop[a-f0-9]{10}$/.test(slug)) {
        outgoing.writeHead(404, { connection: "close" }).end();
        return;
      }
      if (forwardedSlugs.has(slug)) {
        outgoing.writeHead(409, { connection: "close" }).end();
        return;
      }
      forwardedSlugs.add(slug);

      const headers = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (
          value === undefined ||
          ["connection", "content-length", "host", "transfer-encoding"].includes(name)
        ) {
          continue;
        }
        headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      }

      const response = await fetch(new URL("/api/admin/products/createNewProduct", appOrigin), {
        method: "POST",
        headers,
        body,
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(90_000),
      });
      await response.arrayBuffer();
      outgoing.destroy();
    })().catch(() => outgoing.destroy());
  });
}

export default defineConfig({
  allowCypressEnv: false,
  video: false,
  screenshotOnRunFailure: false,
  retries: 0,
  e2e: {
    specPattern: "cypress/e2e/admin/**/*.cy.ts",
    supportFile: false,
    async setupNodeEvents(on, config) {
      const manifestPath = process.env.ADMIN_E2E_MANIFEST;
      if (!manifestPath)
        throw new Error("The isolated admin runner must provide a fixture manifest");
      const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Manifest;
      const origin = new URL(manifest.appOrigin);
      if (
        origin.protocol !== "http:" ||
        origin.hostname !== "127.0.0.1" ||
        !origin.port ||
        origin.origin !== manifest.appOrigin
      )
        throw new Error("Invalid isolated app origin");
      const db = await openOwnedDatabase(manifest.database);
      await db.$disconnect();
      const trackedWarrantyOwnershipFixture = () => {
        const fixture = manifest.warrantyOwnershipFixture;
        if (fixture === undefined) return null;
        const branchA = manifest.accounts.branchA;
        const branchB = manifest.accounts.branchB;
        const branchAId = branchA?.branchIds?.[0];
        const branchId = branchB?.branchIds?.[0];
        if (
          !branchA ||
          !branchB ||
          !Number.isSafeInteger(branchA.userId) ||
          branchA.userId <= 0 ||
          !Number.isSafeInteger(branchB.userId) ||
          branchB.userId <= 0 ||
          !Number.isSafeInteger(branchAId) ||
          typeof branchAId !== "number" ||
          branchAId <= 0 ||
          !Number.isSafeInteger(branchId) ||
          typeof branchId !== "number" ||
          branchId <= 0 ||
          branchAId === branchId ||
          !Number.isSafeInteger(fixture.warrantyId) ||
          fixture.warrantyId <= 0 ||
          !Number.isSafeInteger(fixture.invoiceDetailId) ||
          fixture.invoiceDetailId <= 0 ||
          !Number.isSafeInteger(fixture.invoiceId) ||
          fixture.invoiceId <= 0 ||
          !Number.isSafeInteger(fixture.productId) ||
          fixture.productId <= 0 ||
          !Number.isSafeInteger(fixture.branchId) ||
          fixture.branchId <= 0 ||
          fixture.branchId !== branchId ||
          !Number.isSafeInteger(fixture.transferTargetBranchId) ||
          fixture.transferTargetBranchId !== branchAId ||
          !Number.isSafeInteger(fixture.branchAStockId) ||
          fixture.branchAStockId <= 0 ||
          !Number.isSafeInteger(fixture.branchBStockId) ||
          fixture.branchBStockId <= 0 ||
          !Number.isSafeInteger(fixture.userId) ||
          fixture.userId <= 0 ||
          fixture.userId !== branchB.userId ||
          !/^e2e-warranty-owner-[a-f0-9]{12}$/.test(fixture.warrantyCode)
        ) {
          throw new Error("Invalid tracked warranty ownership fixture");
        }
        return fixture;
      };
      const trackedWarrantyCreateOwnershipFixture = () => {
        const fixture = manifest.warrantyCreateOwnershipFixture;
        if (fixture === undefined) return null;
        const branchA = manifest.accounts.branchA;
        const branchB = manifest.accounts.branchB;
        const branchAId = branchA?.branchIds?.[0];
        const branchBId = branchB?.branchIds?.[0];
        const warrantyCodeMatch = /^e2e-warranty-create-owner-([a-f0-9]{12})$/.exec(
          fixture.warrantyCode
        );
        const attemptedCodeMatch = /^e2e-warranty-create-attempt-([a-f0-9]{12})$/.exec(
          fixture.attemptedWarrantyCode
        );
        if (
          !branchA ||
          !branchB ||
          !Number.isSafeInteger(branchA.userId) ||
          branchA.userId <= 0 ||
          !Number.isSafeInteger(branchB.userId) ||
          branchB.userId <= 0 ||
          branchA.branchIds?.length !== 1 ||
          branchB.branchIds?.length !== 1 ||
          !Number.isSafeInteger(branchAId) ||
          typeof branchAId !== "number" ||
          branchAId <= 0 ||
          !Number.isSafeInteger(branchBId) ||
          typeof branchBId !== "number" ||
          branchBId <= 0 ||
          branchAId === branchBId ||
          !Number.isSafeInteger(fixture.warrantyId) ||
          fixture.warrantyId <= 0 ||
          !Number.isSafeInteger(fixture.invoiceDetailId) ||
          fixture.invoiceDetailId <= 0 ||
          !Number.isSafeInteger(fixture.invoiceId) ||
          fixture.invoiceId <= 0 ||
          !Number.isSafeInteger(fixture.productId) ||
          fixture.productId <= 0 ||
          fixture.branchAId !== branchAId ||
          fixture.branchBId !== branchBId ||
          fixture.branchAUserId !== branchA.userId ||
          fixture.branchBUserId !== branchB.userId ||
          !warrantyCodeMatch ||
          !attemptedCodeMatch ||
          warrantyCodeMatch[1] !== attemptedCodeMatch[1]
        ) {
          throw new Error("Invalid tracked warranty create ownership fixture");
        }
        return fixture;
      };
      const validateWarrantyExpiryFixture = (fixture: WarrantyExpiryFixture) => {
        const branchA = manifest.accounts.branchA;
        const branchB = manifest.accounts.branchB;
        const branchAId = branchA?.branchIds?.[0];
        const branchBId = branchB?.branchIds?.[0];
        if (
          !/^[a-f0-9]{12}$/.test(fixture.suffix) ||
          !branchA ||
          !branchB ||
          !Number.isSafeInteger(branchA.userId) ||
          branchA.userId <= 0 ||
          !Number.isSafeInteger(branchB.userId) ||
          branchB.userId <= 0 ||
          branchA.userId === branchB.userId ||
          branchA.branchIds?.length !== 1 ||
          branchB.branchIds?.length !== 1 ||
          !Number.isSafeInteger(branchAId) ||
          typeof branchAId !== "number" ||
          branchAId <= 0 ||
          !Number.isSafeInteger(branchBId) ||
          typeof branchBId !== "number" ||
          branchBId <= 0 ||
          branchAId === branchBId
        ) {
          throw new Error("The seeded warranty expiry identities are invalid");
        }

        const validateEntry = (
          entry: WarrantyExpiryEntry,
          key: "branchA" | "branchB",
          branchId: number,
          userId: number
        ) => {
          const suffix = fixture.suffix;
          const letter = key === "branchA" ? "a" : "b";
          if (
            !Number.isSafeInteger(entry.product.id) ||
            entry.product.id <= 0 ||
            entry.product.name !== `e2e-warranty-expiry-${suffix}-${letter}-product` ||
            !Number.isSafeInteger(entry.invoice.id) ||
            entry.invoice.id <= 0 ||
            entry.invoice.fullname !== `e2e-warranty-expiry-${suffix}-${letter}-invoice` ||
            entry.invoice.userId !== userId ||
            !Number.isSafeInteger(entry.invoiceDetail.id) ||
            entry.invoiceDetail.id <= 0 ||
            entry.invoiceDetail.invoiceId !== entry.invoice.id ||
            entry.invoiceDetail.productId !== entry.product.id ||
            entry.invoiceDetail.quantity !== 1 ||
            !Number.isSafeInteger(entry.warranty.id) ||
            entry.warranty.id <= 0 ||
            entry.warranty.code !== `e2e-warranty-expiry-${letter}-${suffix}` ||
            entry.warranty.branchId !== branchId ||
            entry.warranty.userId !== userId ||
            entry.warranty.productId !== entry.product.id ||
            entry.warranty.invoiceDetailId !== entry.invoiceDetail.id ||
            entry.warranty.startDate !== "2000-01-01" ||
            entry.warranty.expiryDate !== "2000-01-02" ||
            entry.warranty.status !== "Active"
          ) {
            throw new Error(`Invalid tracked warranty expiry fixture for ${key}`);
          }
        };
        validateEntry(fixture.branchA, "branchA", branchAId, branchA.userId);
        validateEntry(fixture.branchB, "branchB", branchBId, branchB.userId);
        if (
          fixture.branchA.product.id === fixture.branchB.product.id ||
          fixture.branchA.invoice.id === fixture.branchB.invoice.id ||
          fixture.branchA.invoiceDetail.id === fixture.branchB.invoiceDetail.id ||
          fixture.branchA.warranty.id === fixture.branchB.warranty.id ||
          fixture.branchA.warranty.code === fixture.branchB.warranty.code
        ) {
          throw new Error("Warranty expiry fixture rows must be distinct");
        }
        return fixture;
      };
      const trackedWarrantyExpiryFixture = () => {
        const fixture = manifest.warrantyExpiryFixture;
        return fixture === undefined ? null : validateWarrantyExpiryFixture(fixture);
      };
      const persistWarrantyExpiryManifest = async () => {
        const temporaryPath = `${manifestPath}.${randomUUID()}.tmp`;
        try {
          await writeFile(temporaryPath, JSON.stringify(manifest), {
            flag: "wx",
            mode: 0o600,
          });
          await rename(temporaryPath, manifestPath);
        } catch (error) {
          await unlink(temporaryPath).catch(() => undefined);
          throw error;
        }
      };
      const readWarrantyCreateBranchIdentities = async () => {
        const branchA = manifest.accounts.branchA;
        const branchB = manifest.accounts.branchB;
        const branchAId = branchA?.branchIds?.[0];
        const branchBId = branchB?.branchIds?.[0];
        if (
          !branchA ||
          !branchB ||
          !Number.isSafeInteger(branchA.userId) ||
          branchA.userId <= 0 ||
          !Number.isSafeInteger(branchB.userId) ||
          branchB.userId <= 0 ||
          branchA.branchIds?.length !== 1 ||
          branchB.branchIds?.length !== 1 ||
          !Number.isSafeInteger(branchAId) ||
          typeof branchAId !== "number" ||
          branchAId <= 0 ||
          !Number.isSafeInteger(branchBId) ||
          typeof branchBId !== "number" ||
          branchBId <= 0 ||
          branchAId === branchBId
        ) {
          throw new Error("The seeded Branch A and Branch B manifest identities are invalid");
        }
        const ownedDb = await openOwnedDatabase(manifest.database);
        try {
          const [branchAUser, branchBUser, branchARows, branchBRows] = await Promise.all([
            ownedDb.client.findUnique({
              where: { UserID: branchA.userId },
              select: { UserID: true, Role: true },
            }),
            ownedDb.client.findUnique({
              where: { UserID: branchB.userId },
              select: { UserID: true, Role: true },
            }),
            ownedDb.branch.findMany({
              where: { UserID: branchA.userId },
              select: { branchid: true },
              orderBy: { branchid: "asc" },
            }),
            ownedDb.branch.findMany({
              where: { UserID: branchB.userId },
              select: { branchid: true },
              orderBy: { branchid: "asc" },
            }),
          ]);
          if (branchAUser?.Role !== "Branch" || branchAUser.UserID !== branchA.userId)
            throw new Error("The seeded Branch A database user is not a Branch user");
          if (branchBUser?.Role !== "Branch" || branchBUser.UserID !== branchB.userId)
            throw new Error("The seeded Branch B database user is not a Branch user");
          if (branchARows.length !== 1 || branchARows[0].branchid !== branchAId)
            throw new Error("The manifest Branch A ID is not its single owned database branch");
          if (branchBRows.length !== 1 || branchBRows[0].branchid !== branchBId)
            throw new Error("The manifest Branch B ID is not its single owned database branch");
          return {
            branchA: { userId: branchAUser.UserID, branchId: branchARows[0].branchid },
            branchB: { userId: branchBUser.UserID, branchId: branchBRows[0].branchid },
          };
        } finally {
          await ownedDb.$disconnect();
        }
      };
      config.baseUrl = manifest.appOrigin;
      const proxy = createPostCommitDropProxy(manifest.appOrigin);
      await new Promise<void>((resolve, reject) => {
        proxy.once("error", reject);
        proxy.listen(0, "127.0.0.1", resolve);
      });
      const address = proxy.address();
      if (!address || typeof address === "string") {
        throw new Error("Product create fault proxy did not bind to loopback");
      }
      config.env = {
        productCreateDropProxyUrl: `http://127.0.0.1:${address.port}/drop-after-commit`,
      };
      on("after:run", async () => {
        await new Promise<void>((resolve, reject) => {
          proxy.close((error) => (error ? reject(error) : resolve()));
        });
      });
      const artifactDir = process.env.ADMIN_E2E_ARTIFACT_DIR;
      if (artifactDir) {
        if (!path.isAbsolute(artifactDir)) throw new Error("Invalid isolated artifact directory");
        config.downloadsFolder = path.join(artifactDir, "downloads");
        config.screenshotsFolder = path.join(artifactDir, "screenshots");
        config.videosFolder = path.join(artifactDir, "videos");
      }
      const roles = new Set([
        "admin",
        "admin2",
        "branchA",
        "branchB",
        "branchless",
        "multiBranch",
        "public",
      ]);
      on("task", {
        "admin:app-origin"() {
          return manifest.appOrigin;
        },
        "admin:cleanup-owned-storage"(input: unknown) {
          return cleanupOwnedHomeStorage(input, manifest);
        },
        async "admin:read-bulk-delete-product"(input: unknown) {
          if (!input || typeof input !== "object") {
            throw new Error("Bulk-delete readback requires the exact product fixture");
          }
          const fixture = input as { productId?: unknown; slug?: unknown };
          const invalidFields = [
            ...(typeof fixture.productId !== "number" ? ["productId type"] : []),
            ...(typeof fixture.productId === "number" &&
            Number.isSafeInteger(fixture.productId) &&
            fixture.productId > 0
              ? []
              : ["productId value"]),
            ...(typeof fixture.slug !== "string" ? ["slug type"] : []),
            ...(typeof fixture.slug === "string" &&
            /^e2ebulkselected[a-f0-9]{10}$/.test(fixture.slug)
              ? []
              : ["slug pattern"]),
          ];
          if (invalidFields.length > 0) {
            throw new Error(`Bulk-delete readback rejected: ${invalidFields.join(", ")}`);
          }
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            return await ownedDb.product.findUnique({
              where: { ProductId: fixture.productId as number },
              select: { ProductId: true, Slug: true },
            });
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:product-pagination-create"(input: unknown) {
          if (input !== null) throw new Error("Product pagination fixture accepts no input");
          const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
          const prefix = `e2eprice500${suffix}`;
          const categorySlug = `e2e-price500-${suffix}`;
          const targetType = `${prefix}target`;
          const types = [
            targetType,
            ...Array.from({ length: 500 }, (_, index) => `${prefix}item${index + 1}`),
          ];
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            return await ownedDb.$transaction(async (tx) => {
              const category = await tx.category.create({
                data: {
                  Name: `E2E price pagination ${suffix}`,
                  Available: true,
                  Slug: categorySlug,
                },
              });
              await tx.product.createMany({
                data: types.map((Type) => ({
                  Name: Type,
                  Type,
                  Price: "10",
                  Discount: "0",
                  Partner_Price: "5",
                  Available: true,
                  CategoryId: category.CategoryID,
                  Slug: Type,
                })),
              });
              const products = await tx.product.findMany({
                where: { CategoryId: category.CategoryID, Type: { startsWith: prefix } },
                select: { ProductId: true, Type: true, Slug: true },
                orderBy: { ProductId: "asc" },
              });
              if (
                products.length !== 501 ||
                products[0]?.Type !== targetType ||
                products.some(
                  (product) => !product.Type?.startsWith(prefix) || product.Slug !== product.Type
                )
              ) {
                throw new Error("Product pagination fixture could not prove exact row ownership");
              }
              return {
                suffix,
                categoryId: category.CategoryID,
                categorySlug,
                targetType,
                productIds: products.map(({ ProductId }) => ProductId),
              };
            });
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:product-pagination-cleanup"(input: unknown) {
          if (!input || typeof input !== "object")
            throw new Error("Product pagination cleanup requires the exact fixture");
          const fixture = input as {
            suffix?: unknown;
            categoryId?: unknown;
            categorySlug?: unknown;
            targetType?: unknown;
            productIds?: unknown;
          };
          if (
            typeof fixture.suffix !== "string" ||
            !/^[a-f0-9]{10}$/.test(fixture.suffix) ||
            typeof fixture.categoryId !== "number" ||
            !Number.isSafeInteger(fixture.categoryId) ||
            fixture.categoryId <= 0 ||
            fixture.categorySlug !== `e2e-price500-${fixture.suffix}` ||
            fixture.targetType !== `e2eprice500${fixture.suffix}target` ||
            !Array.isArray(fixture.productIds) ||
            fixture.productIds.length !== 501 ||
            fixture.productIds.some((id) => !Number.isSafeInteger(id) || id <= 0)
          ) {
            throw new Error("Product pagination cleanup received an invalid fixture identity");
          }
          const productIds = fixture.productIds as number[];
          if (new Set(productIds).size !== productIds.length)
            throw new Error("Product pagination cleanup requires 501 distinct ProductIds");
          const prefix = `e2eprice500${fixture.suffix}`;
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            return await ownedDb.$transaction(async (tx) => {
              const category = await tx.category.findUnique({
                where: { CategoryID: fixture.categoryId as number },
                select: { CategoryID: true, Slug: true },
              });
              const categoryProducts = await tx.product.findMany({
                where: { CategoryId: fixture.categoryId as number },
                select: { ProductId: true, Type: true, Slug: true },
              });
              if (
                category?.Slug !== fixture.categorySlug ||
                categoryProducts.length !== productIds.length ||
                categoryProducts.some(
                  (product) =>
                    !productIds.includes(product.ProductId) ||
                    !product.Type?.startsWith(prefix) ||
                    product.Slug !== product.Type
                )
              ) {
                throw new Error("Product pagination cleanup ownership verification failed");
              }
              const deletedProducts = await tx.product.deleteMany({
                where: { ProductId: { in: productIds }, CategoryId: fixture.categoryId as number },
              });
              const deletedCategories = await tx.category.deleteMany({
                where: {
                  CategoryID: fixture.categoryId as number,
                  Slug: fixture.categorySlug as string,
                },
              });
              if (deletedProducts.count !== 501 || deletedCategories.count !== 1) {
                throw new Error("Product pagination cleanup removed an unexpected number of rows");
              }
              return {
                deletedProducts: deletedProducts.count,
                deletedCategories: deletedCategories.count,
              };
            });
          } finally {
            await ownedDb.$disconnect();
          }
        },
        "admin:credentials"(role: string) {
          if (!roles.has(role) || !manifest.accounts[role]) throw new Error("Unknown test role");
          const { username, password } = manifest.accounts[role];
          return { username, password };
        },
        "admin:branch-id"(role: string) {
          if (!["branchA", "branchB"].includes(role) || !manifest.accounts[role])
            throw new Error("Unknown test branch");
          const branchId = manifest.accounts[role].branchIds?.[0];
          if (!Number.isSafeInteger(branchId)) throw new Error("Test branch fixture is missing");
          return branchId;
        },
        async "admin:branch-code"(role: string) {
          if (!["branchA", "branchB"].includes(role) || !manifest.accounts[role])
            throw new Error("Unknown test branch");
          const account = manifest.accounts[role];
          const branchId = account.branchIds?.[0];
          if (!Number.isSafeInteger(branchId)) throw new Error("Test branch fixture is missing");
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const branch = await ownedDb.branch.findUnique({
              where: { branchid: branchId },
              select: { UserID: true, name: true, location: true },
            });
            if (!branch || branch.UserID !== account.userId)
              throw new Error("Test branch identity does not match the seeded account");
            return branch.location || branch.name.substring(0, 2).toUpperCase();
          } finally {
            await ownedDb.$disconnect();
          }
        },
        "admin:phone-number"(role: string) {
          if (!roles.has(role) || !manifest.accounts[role]) throw new Error("Unknown test role");
          return manifest.accounts[role].phoneNumber;
        },
        "admin:user-id"(role: string) {
          if (!roles.has(role) || !manifest.accounts[role]) throw new Error("Unknown test role");
          return manifest.accounts[role].userId;
        },
        async "admin:product-spec-integrity-snapshot"(input: unknown) {
          if (!input || typeof input !== "object")
            throw new Error("Product specification read requires exact test products");
          const products = (input as { products?: unknown }).products;
          if (!Array.isArray(products) || products.length !== 2)
            throw new Error("Product specification read requires two exact test products");
          const exactProducts = products as Array<{ id?: unknown; slug?: unknown }>;
          if (
            exactProducts.some(
              (product) =>
                !Number.isSafeInteger(product?.id) ||
                typeof product?.slug !== "string" ||
                !/^e2especintegrity(?:own|foreign)[a-f0-9]{10}$/.test(product.slug)
            )
          ) {
            throw new Error("Product specification read requires owned integrity fixtures");
          }
          const productIds = exactProducts.map((product) => product.id as number);
          const slugs = exactProducts.map((product) => product.slug as string);
          if (new Set(productIds).size !== 2 || new Set(slugs).size !== 2)
            throw new Error("Product specification read requires distinct fixture identities");

          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const matchedProducts = await ownedDb.product.findMany({
              where: { ProductId: { in: productIds }, Slug: { in: slugs } },
              select: { ProductId: true, Slug: true },
            });
            if (
              matchedProducts.length !== 2 ||
              productIds.some(
                (id) => !matchedProducts.some((product) => product.ProductId === id)
              ) ||
              slugs.some((slug) => !matchedProducts.some((product) => product.Slug === slug))
            ) {
              throw new Error(
                "Product specification read could not verify exact fixture ownership"
              );
            }
            const specs = await ownedDb.productSpecs.findMany({
              where: { ProductId: { in: productIds } },
              select: {
                ProductSpecsId: true,
                ProductId: true,
                Title: true,
                Description: true,
                Available: true,
              },
              orderBy: [{ ProductId: "asc" }, { ProductSpecsId: "asc" }],
            });
            return { specs };
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:product-faq-integrity-snapshot"(input: unknown) {
          if (!input || typeof input !== "object")
            throw new Error("Product FAQ read requires exact test products");
          const products = (input as { products?: unknown }).products;
          if (!Array.isArray(products) || products.length !== 2)
            throw new Error("Product FAQ read requires two exact test products");
          const exactProducts = products as Array<{ id?: unknown; slug?: unknown }>;
          if (
            exactProducts.some(
              (product) =>
                !Number.isSafeInteger(product?.id) ||
                typeof product?.slug !== "string" ||
                !/^e2efaqintegrity(?:own|foreign)[a-f0-9]{10}$/.test(product.slug)
            )
          ) {
            throw new Error("Product FAQ read requires owned integrity fixtures");
          }
          const productIds = exactProducts.map((product) => product.id as number);
          const slugs = exactProducts.map((product) => product.slug as string);
          if (new Set(productIds).size !== 2 || new Set(slugs).size !== 2)
            throw new Error("Product FAQ read requires distinct fixture identities");

          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const matchedProducts = await ownedDb.product.findMany({
              where: { ProductId: { in: productIds }, Slug: { in: slugs } },
              select: { ProductId: true, Slug: true },
            });
            if (
              matchedProducts.length !== 2 ||
              productIds.some(
                (id) => !matchedProducts.some((product) => product.ProductId === id)
              ) ||
              slugs.some((slug) => !matchedProducts.some((product) => product.Slug === slug))
            ) {
              throw new Error("Product FAQ read could not verify exact fixture ownership");
            }
            const faqs = await ownedDb.fAQs.findMany({
              where: { ProductId: { in: productIds } },
              select: {
                FAQsId: true,
                ProductId: true,
                Title: true,
                Description: true,
                Available: true,
              },
              orderBy: [{ ProductId: "asc" }, { FAQsId: "asc" }],
            });
            return { faqs };
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:product-detail-integrity-snapshot"(input: unknown) {
          if (!input || typeof input !== "object")
            throw new Error("Product detail read requires exact test fixtures");
          const value = input as { products?: unknown; details?: unknown };
          if (!Array.isArray(value.products) || value.products.length !== 2)
            throw new Error("Product detail read requires two exact test products");
          if (!Array.isArray(value.details) || value.details.length !== 3)
            throw new Error("Product detail read requires three exact master details");

          const products = value.products as Array<{ id?: unknown; slug?: unknown }>;
          const details = value.details as Array<{ id?: unknown; title?: unknown }>;
          if (
            products.some(
              (product) =>
                !Number.isSafeInteger(product?.id) ||
                typeof product?.slug !== "string" ||
                !/^e2edetailintegrity(?:own|foreign)[a-f0-9]{10}$/.test(product.slug)
            ) ||
            details.some(
              (detail) =>
                !Number.isSafeInteger(detail?.id) ||
                typeof detail?.title !== "string" ||
                !/^E2E detail integrity (?:original|replacement|foreign) [a-f0-9]{10}$/.test(
                  detail.title
                )
            )
          ) {
            throw new Error("Product detail read requires owned integrity fixtures");
          }

          const productIds = products.map((product) => product.id as number);
          const slugs = products.map((product) => product.slug as string);
          const detailIds = details.map((detail) => detail.id as number);
          const titles = details.map((detail) => detail.title as string);
          if (
            new Set(productIds).size !== 2 ||
            new Set(slugs).size !== 2 ||
            new Set(detailIds).size !== 3 ||
            new Set(titles).size !== 3
          ) {
            throw new Error("Product detail read requires distinct fixture identities");
          }

          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const matchedProducts = await ownedDb.product.findMany({
              where: { ProductId: { in: productIds }, Slug: { in: slugs } },
              select: { ProductId: true, Slug: true },
            });
            if (
              matchedProducts.length !== 2 ||
              productIds.some(
                (id) => !matchedProducts.some((product) => product.ProductId === id)
              ) ||
              slugs.some((slug) => !matchedProducts.some((product) => product.Slug === slug))
            ) {
              throw new Error("Product detail read could not verify exact fixture ownership");
            }

            const masterDetails = await ownedDb.master_ProductOverviewDetails.findMany({
              where: { ProductOverviewDetailsId: { in: detailIds } },
              select: { ProductOverviewDetailsId: true, Title: true, Description: true, Img: true },
              orderBy: { ProductOverviewDetailsId: "asc" },
            });
            if (
              masterDetails.length !== 3 ||
              details.some(
                (detail) =>
                  !masterDetails.some(
                    (row) =>
                      row.ProductOverviewDetailsId === detail.id && row.Title === detail.title
                  )
              )
            ) {
              throw new Error("Product detail read could not verify exact master detail ownership");
            }

            const associations = await ownedDb.details_ProductOverviewDetails.findMany({
              where: { productid: { in: productIds } },
              select: {
                id: true,
                ProductOverviewDetailsId: true,
                productid: true,
                ProductName: true,
              },
              orderBy: [{ productid: "asc" }, { ProductOverviewDetailsId: "asc" }],
            });
            return { masterDetails, associations };
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:record-password-ids"(role: string) {
          if (!roles.has(role) || !manifest.accounts[role]) throw new Error("Unknown test role");
          const account = manifest.accounts[role];
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const rows = await ownedDb.password.findMany({
              where: { UserId: account.userId },
              select: { PasswordId: true },
              orderBy: { PasswordId: "asc" },
            });
            const passwordIds = rows.map((row) => row.PasswordId);
            if (!passwordIds.includes(account.passwordId))
              throw new Error("The seeded password record is missing");
            account.passwordIds = passwordIds;
            await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
            return passwordIds.length;
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:restore-seeded-password"(role: string) {
          if (!roles.has(role) || !manifest.accounts[role]) throw new Error("Unknown test role");
          const account = manifest.accounts[role];
          const passwordHash = await bcrypt.hash(account.password, 4);
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const passwordIds = await ownedDb.$transaction(async (tx) => {
              const user = await tx.client.findUnique({
                where: { UserID: account.userId },
                select: { UserID: true },
              });
              if (!user) throw new Error("The seeded user fixture is missing");

              const seededPassword = await tx.password.findFirst({
                where: { PasswordId: account.passwordId, UserId: account.userId },
                select: { PasswordId: true },
              });
              if (!seededPassword) throw new Error("The seeded password record is missing");

              await tx.password.updateMany({
                where: { UserId: account.userId },
                data: { Active: false },
              });
              const restored = await tx.password.updateMany({
                where: { PasswordId: account.passwordId, UserId: account.userId },
                data: { Password1: passwordHash, Active: true },
              });
              if (restored.count !== 1) throw new Error("Could not restore the seeded password");

              const activePasswords = await tx.password.findMany({
                where: { UserId: account.userId, Active: true },
                select: { PasswordId: true },
              });
              if (
                activePasswords.length !== 1 ||
                activePasswords[0]?.PasswordId !== account.passwordId
              ) {
                throw new Error("The seeded account does not have exactly one active password");
              }

              const rows = await tx.password.findMany({
                where: { UserId: account.userId },
                select: { PasswordId: true },
                orderBy: { PasswordId: "asc" },
              });
              return rows.map((row) => row.PasswordId);
            });
            account.passwordIds = passwordIds;
            await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
            return passwordIds.length;
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:user-role"(role: string) {
          if (!roles.has(role) || !manifest.accounts[role]) throw new Error("Unknown test role");
          const account = manifest.accounts[role];
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const user = await ownedDb.client.findUnique({
              where: { UserID: account.userId },
              select: { Role: true },
            });
            if (!user) throw new Error("The seeded user fixture is missing");
            return user.Role;
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:branch-a-db-identity"() {
          const account = manifest.accounts.branchA;
          const branchId = account?.branchIds?.[0];
          if (
            !account ||
            !Number.isSafeInteger(account.userId) ||
            account.userId <= 0 ||
            account.branchIds?.length !== 1 ||
            !Number.isSafeInteger(branchId) ||
            typeof branchId !== "number" ||
            branchId <= 0
          ) {
            throw new Error("The seeded Branch A manifest identity is invalid");
          }
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const [user, branches] = await Promise.all([
              ownedDb.client.findUnique({
                where: { UserID: account.userId },
                select: { UserID: true, Role: true },
              }),
              ownedDb.branch.findMany({
                where: { UserID: account.userId },
                select: { branchid: true },
                orderBy: { branchid: "asc" },
              }),
            ]);
            if (!user || user.Role !== "Branch")
              throw new Error("The seeded Branch A database user is not a Branch user");
            if (branches.length !== 1 || branches[0].branchid !== branchId)
              throw new Error("The manifest Branch A ID is not its single owned database branch");
            return { userId: user.UserID, branchId: branches[0].branchid };
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:warranty-create-branch-db-identities"() {
          return readWarrantyCreateBranchIdentities();
        },
        async "admin:record-test-comment"(input: unknown) {
          if (
            !input ||
            typeof input !== "object" ||
            !Number.isSafeInteger((input as { id?: unknown }).id) ||
            !Number.isSafeInteger((input as { blogId?: unknown }).blogId) ||
            ((input as { parentId?: unknown }).parentId !== undefined &&
              (input as { parentId?: unknown }).parentId !== null &&
              (!Number.isSafeInteger((input as { parentId?: unknown }).parentId) ||
                Number((input as { parentId?: unknown }).parentId) <= 0)) ||
            typeof (input as { body?: unknown }).body !== "string"
          ) {
            throw new Error("Invalid test comment ownership record");
          }
          const { id, blogId, body } = input as { id: number; blogId: number; body: string };
          const parentId = (input as { parentId?: number | null }).parentId ?? null;
          if (id <= 0 || blogId <= 0 || body.length === 0 || body.length > 2000)
            throw new Error("Invalid test comment ownership record");
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const comment = await ownedDb.publicComment.findUnique({
              where: { id },
              select: { id: true, blogId: true, parentId: true, body: true },
            });
            if (
              !comment ||
              comment.blogId !== blogId ||
              comment.parentId !== parentId ||
              comment.body !== body
            )
              throw new Error("The exact test comment could not be verified");
            manifest.testComments ??= [];
            if (
              parentId !== null &&
              !manifest.testComments.some((tracked) => tracked.id === parentId)
            ) {
              throw new Error("The exact parent comment must be tracked before its reply");
            }
            if (manifest.testComments.some((tracked) => tracked.id === id))
              throw new Error("The test comment is already tracked");
            manifest.testComments.push({ id, blogId, body, parentId });
            await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
            return true;
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:cleanup-test-comments"(input: unknown) {
          if (
            !Array.isArray(input) ||
            input.length === 0 ||
            input.some((id) => !Number.isSafeInteger(id) || Number(id) <= 0)
          ) {
            throw new Error("Test comment cleanup requires exact positive comment IDs");
          }
          const commentIds = input as number[];
          const idSet = new Set(commentIds);
          if (idSet.size !== commentIds.length)
            throw new Error("Test comment cleanup does not accept duplicate IDs");
          const allTrackedComments = manifest.testComments ?? [];
          const trackedComments = commentIds.map((id) =>
            allTrackedComments.find((comment) => comment.id === id)
          );
          if (trackedComments.some((comment) => comment === undefined))
            throw new Error("Test comment cleanup accepts only manifest-owned comment IDs");
          const exactTrackedComments = trackedComments as NonNullable<
            (typeof allTrackedComments)[number]
          >[];
          if (
            exactTrackedComments.some(
              (comment) => comment.parentId !== null && !idSet.has(comment.parentId)
            )
          ) {
            throw new Error("Test comment cleanup must include every tracked parent comment");
          }

          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            await ownedDb.$transaction(async (tx) => {
              const rows = await tx.publicComment.findMany({
                where: { id: { in: commentIds } },
                select: { id: true, blogId: true, parentId: true, body: true },
              });
              if (
                rows.length !== exactTrackedComments.length ||
                exactTrackedComments.some((expected) => {
                  const actual = rows.find((row) => row.id === expected.id);
                  return (
                    !actual ||
                    actual.blogId !== expected.blogId ||
                    actual.parentId !== (expected.parentId ?? null) ||
                    actual.body !== expected.body
                  );
                })
              ) {
                throw new Error("The exact manifest-owned test comments changed before cleanup");
              }

              const deleteExactComments = (items: typeof exactTrackedComments) =>
                items.length
                  ? tx.publicComment.deleteMany({
                      where: {
                        OR: items.map(({ id, blogId, body, parentId }) => ({
                          id,
                          blogId,
                          parentId: parentId ?? null,
                          body,
                        })),
                      },
                    })
                  : Promise.resolve({ count: 0 });
              const deletedReplies = await deleteExactComments(
                exactTrackedComments.filter((comment) => comment.parentId !== null)
              );
              const deletedRoots = await deleteExactComments(
                exactTrackedComments.filter((comment) => comment.parentId === null)
              );
              if (deletedReplies.count + deletedRoots.count !== commentIds.length)
                throw new Error("Test comment cleanup did not remove every exact comment");
            });

            const remainingCount = await ownedDb.publicComment.count({
              where: { id: { in: commentIds } },
            });
            if (remainingCount !== 0) throw new Error("Exact test comments remain after cleanup");
            manifest.testComments = allTrackedComments.filter((comment) => !idSet.has(comment.id));
            await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
            return commentIds.length;
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:create-warranty-ownership-fixture"() {
          if (trackedWarrantyOwnershipFixture())
            throw new Error("A warranty ownership fixture is already tracked");
          const branchA = manifest.accounts.branchA;
          const branchB = manifest.accounts.branchB;
          const transferTargetBranchId = branchA?.branchIds?.[0];
          const branchId = branchB?.branchIds?.[0];
          if (
            !branchA ||
            !branchB ||
            !Number.isSafeInteger(branchA.userId) ||
            !Number.isSafeInteger(transferTargetBranchId) ||
            typeof transferTargetBranchId !== "number" ||
            branchA.userId <= 0 ||
            transferTargetBranchId <= 0 ||
            !Number.isSafeInteger(branchB.userId) ||
            !Number.isSafeInteger(branchId) ||
            typeof branchId !== "number" ||
            transferTargetBranchId === branchId ||
            branchB.userId <= 0 ||
            branchId <= 0
          ) {
            throw new Error("The seeded Branch B fixture is missing");
          }
          const warrantyCode = `e2e-warranty-owner-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
          const fixtureName = `e2e warranty ownership ${warrantyCode}`;
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const [ownerBranch, targetBranch, owner, target] = await Promise.all([
              ownedDb.branch.findUnique({
                where: { branchid: branchId },
                select: { UserID: true },
              }),
              ownedDb.branch.findUnique({
                where: { branchid: transferTargetBranchId },
                select: { UserID: true },
              }),
              ownedDb.client.findUnique({
                where: { UserID: branchB.userId },
                select: { Role: true },
              }),
              ownedDb.client.findUnique({
                where: { UserID: branchA.userId },
                select: { Role: true },
              }),
            ]);
            if (
              ownerBranch?.UserID !== branchB.userId ||
              targetBranch?.UserID !== branchA.userId ||
              owner?.Role !== "Branch" ||
              target?.Role !== "Branch"
            )
              throw new Error("The seeded Branch B database fixture is missing");
            const fixture = await ownedDb.$transaction(async (tx) => {
              const product = await tx.product.create({
                data: { Name: fixtureName },
                select: { ProductId: true },
              });
              const invoice = await tx.invoice.create({
                data: { Fullname: fixtureName, UserId: branchB.userId },
                select: { Invoiceid: true },
              });
              const detail = await tx.invoice_Details.create({
                data: {
                  Invoiceid: invoice.Invoiceid,
                  ProductId: product.ProductId,
                  quantity: 1,
                },
                select: { Invoice_Details: true },
              });
              const targetStock = await tx.branchproduct.create({
                data: {
                  branchid: transferTargetBranchId,
                  ProductId: product.ProductId,
                  quantity: 3,
                },
                select: { branchproductid: true },
              });
              const ownerStock = await tx.branchproduct.create({
                data: { branchid: branchId, ProductId: product.ProductId, quantity: 4 },
                select: { branchproductid: true },
              });
              const warranty = await tx.warranty.create({
                data: {
                  userid: branchB.userId,
                  invoicedetailid: detail.Invoice_Details,
                  branchid: branchId,
                  warrantycode: warrantyCode,
                  ProductId: product.ProductId,
                  startdate: "2026-01-01",
                  expirydate: "2099-01-01",
                  status: "Active",
                },
                select: { warrantyid: true },
              });
              return {
                warrantyId: warranty.warrantyid,
                invoiceDetailId: detail.Invoice_Details,
                invoiceId: invoice.Invoiceid,
                productId: product.ProductId,
                branchId,
                transferTargetBranchId,
                branchAStockId: targetStock.branchproductid,
                branchBStockId: ownerStock.branchproductid,
                userId: branchB.userId,
                warrantyCode,
              };
            });
            manifest.warrantyOwnershipFixture = fixture;
            try {
              await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
            } catch (error) {
              await ownedDb.$transaction([
                ownedDb.warranty.deleteMany({ where: { warrantyid: fixture.warrantyId } }),
                ownedDb.branchproduct.deleteMany({
                  where: {
                    branchproductid: { in: [fixture.branchAStockId, fixture.branchBStockId] },
                  },
                }),
                ownedDb.invoice_Details.deleteMany({
                  where: { Invoice_Details: fixture.invoiceDetailId },
                }),
                ownedDb.invoice.deleteMany({ where: { Invoiceid: fixture.invoiceId } }),
                ownedDb.product.deleteMany({ where: { ProductId: fixture.productId } }),
              ]);
              delete manifest.warrantyOwnershipFixture;
              throw error;
            }
            return fixture;
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:read-warranty-ownership-fixture"() {
          const fixture = trackedWarrantyOwnershipFixture();
          if (!fixture) throw new Error("No warranty ownership fixture is tracked");
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            return await ownedDb.warranty.findUnique({
              where: { warrantyid: fixture.warrantyId },
              select: {
                warrantyid: true,
                warrantycode: true,
                branchid: true,
                status: true,
                invoicedetailid: true,
                ProductId: true,
                userid: true,
                startdate: true,
                expirydate: true,
              },
            });
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:read-warranty-transfer-state"() {
          const fixture = trackedWarrantyOwnershipFixture();
          if (!fixture) throw new Error("No warranty ownership fixture is tracked");
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const [warranty, stockRows] = await Promise.all([
              ownedDb.warranty.findUnique({
                where: { warrantyid: fixture.warrantyId },
                select: {
                  warrantyid: true,
                  warrantycode: true,
                  branchid: true,
                  ProductId: true,
                  status: true,
                  startdate: true,
                  expirydate: true,
                },
              }),
              ownedDb.branchproduct.findMany({
                where: {
                  branchproductid: { in: [fixture.branchAStockId, fixture.branchBStockId] },
                },
                select: { branchproductid: true, branchid: true, ProductId: true, quantity: true },
                orderBy: { branchid: "asc" },
              }),
            ]);
            return { warranty, stockRows };
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:cleanup-warranty-ownership-fixture"() {
          const fixture = trackedWarrantyOwnershipFixture();
          if (!fixture) {
            return {
              removed: false,
              integrityMismatch: false,
              absent: {
                warranty: true,
                invoiceDetail: true,
                invoice: true,
                product: true,
                stockRows: true,
              },
              ids: null,
            };
          }
          const fixtureName = `e2e warranty ownership ${fixture.warrantyCode}`;
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const [warranty, detail, invoice, product, stockRows] = await Promise.all([
              ownedDb.warranty.findUnique({
                where: { warrantyid: fixture.warrantyId },
                select: {
                  userid: true,
                  invoicedetailid: true,
                  branchid: true,
                  warrantycode: true,
                  ProductId: true,
                  status: true,
                  startdate: true,
                  expirydate: true,
                },
              }),
              ownedDb.invoice_Details.findUnique({
                where: { Invoice_Details: fixture.invoiceDetailId },
                select: { Invoiceid: true, ProductId: true, quantity: true },
              }),
              ownedDb.invoice.findUnique({
                where: { Invoiceid: fixture.invoiceId },
                select: { UserId: true, Fullname: true },
              }),
              ownedDb.product.findUnique({
                where: { ProductId: fixture.productId },
                select: { Name: true },
              }),
              ownedDb.branchproduct.findMany({
                where: {
                  branchproductid: { in: [fixture.branchAStockId, fixture.branchBStockId] },
                },
                select: { branchproductid: true, branchid: true, ProductId: true, quantity: true },
                orderBy: { branchproductid: "asc" },
              }),
            ]);
            const initialStockState =
              stockRows.length === 2 &&
              stockRows.some(
                (row) =>
                  row.branchproductid === fixture.branchAStockId &&
                  row.branchid === fixture.transferTargetBranchId &&
                  row.ProductId === fixture.productId &&
                  row.quantity === 3
              ) &&
              stockRows.some(
                (row) =>
                  row.branchproductid === fixture.branchBStockId &&
                  row.branchid === fixture.branchId &&
                  row.ProductId === fixture.productId &&
                  row.quantity === 4
              );
            const transferredStockState =
              stockRows.length === 2 &&
              stockRows.some(
                (row) =>
                  row.branchproductid === fixture.branchAStockId &&
                  row.branchid === fixture.transferTargetBranchId &&
                  row.ProductId === fixture.productId &&
                  row.quantity === 2
              ) &&
              stockRows.some(
                (row) =>
                  row.branchproductid === fixture.branchBStockId &&
                  row.branchid === fixture.branchId &&
                  row.ProductId === fixture.productId &&
                  row.quantity === 5
              );
            const warrantyStateMatchesFixture = warranty
              ? warranty.warrantycode === fixture.warrantyCode &&
                (warranty.branchid === fixture.branchId ||
                  warranty.branchid === fixture.transferTargetBranchId) &&
                warranty.status === "Active" &&
                warranty.startdate === "2026-01-01" &&
                warranty.expirydate === "2099-01-01" &&
                warranty.userid === fixture.userId &&
                warranty.invoicedetailid === fixture.invoiceDetailId &&
                warranty.ProductId === fixture.productId &&
                ((warranty.branchid === fixture.branchId && initialStockState) ||
                  (warranty.branchid === fixture.transferTargetBranchId && transferredStockState))
              : initialStockState;
            const integrityMismatch =
              !warrantyStateMatchesFixture ||
              !detail ||
              !invoice ||
              !product ||
              detail.Invoiceid !== fixture.invoiceId ||
              detail.ProductId !== fixture.productId ||
              detail.quantity !== 1 ||
              invoice.UserId !== fixture.userId ||
              invoice.Fullname !== fixtureName ||
              product.Name !== fixtureName ||
              !(initialStockState || transferredStockState);
            await ownedDb.$transaction([
              ownedDb.warranty.deleteMany({ where: { warrantyid: fixture.warrantyId } }),
              ownedDb.branchproduct.deleteMany({
                where: {
                  branchproductid: { in: [fixture.branchAStockId, fixture.branchBStockId] },
                },
              }),
              ownedDb.invoice_Details.deleteMany({
                where: { Invoice_Details: fixture.invoiceDetailId },
              }),
              ownedDb.invoice.deleteMany({ where: { Invoiceid: fixture.invoiceId } }),
              ownedDb.product.deleteMany({ where: { ProductId: fixture.productId } }),
            ]);
            const [warrantyCount, detailCount, invoiceCount, productCount, stockCount] =
              await Promise.all([
                ownedDb.warranty.count({ where: { warrantyid: fixture.warrantyId } }),
                ownedDb.invoice_Details.count({
                  where: { Invoice_Details: fixture.invoiceDetailId },
                }),
                ownedDb.invoice.count({ where: { Invoiceid: fixture.invoiceId } }),
                ownedDb.product.count({ where: { ProductId: fixture.productId } }),
                ownedDb.branchproduct.count({
                  where: {
                    branchproductid: { in: [fixture.branchAStockId, fixture.branchBStockId] },
                  },
                }),
              ]);
            const absent = {
              warranty: warrantyCount === 0,
              invoiceDetail: detailCount === 0,
              invoice: invoiceCount === 0,
              product: productCount === 0,
              stockRows: stockCount === 0,
            };
            if (Object.values(absent).some((isAbsent) => !isAbsent))
              throw new Error("Tracked warranty ownership fixture cleanup was incomplete");
            delete manifest.warrantyOwnershipFixture;
            await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
            return {
              removed: true,
              integrityMismatch,
              absent,
              ids: {
                warrantyId: fixture.warrantyId,
                invoiceDetailId: fixture.invoiceDetailId,
                invoiceId: fixture.invoiceId,
                productId: fixture.productId,
                branchAStockId: fixture.branchAStockId,
                branchBStockId: fixture.branchBStockId,
              },
            };
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:create-warranty-create-ownership-fixture"() {
          if (trackedWarrantyCreateOwnershipFixture())
            throw new Error("A warranty create ownership fixture is already tracked");
          if (manifest.warrantyCreateOwnershipFixture !== undefined)
            throw new Error("A warranty create ownership fixture is already tracked");
          const identities = await readWarrantyCreateBranchIdentities();
          const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
          const warrantyCode = `e2e-warranty-create-owner-${suffix}`;
          const attemptedWarrantyCode = `e2e-warranty-create-attempt-${suffix}`;
          const fixtureName = `e2e warranty create ownership ${suffix}`;
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const fixture = await ownedDb.$transaction(async (tx) => {
              const product = await tx.product.create({
                data: { Name: fixtureName },
                select: { ProductId: true },
              });
              const invoice = await tx.invoice.create({
                data: { Fullname: fixtureName, UserId: identities.branchA.userId },
                select: { Invoiceid: true },
              });
              const detail = await tx.invoice_Details.create({
                data: {
                  Invoiceid: invoice.Invoiceid,
                  ProductId: product.ProductId,
                  quantity: 1,
                },
                select: { Invoice_Details: true },
              });
              const warranty = await tx.warranty.create({
                data: {
                  userid: identities.branchA.userId,
                  invoicedetailid: detail.Invoice_Details,
                  branchid: identities.branchA.branchId,
                  warrantycode: warrantyCode,
                  ProductId: product.ProductId,
                  startdate: "2026-01-01",
                  expirydate: "2099-01-01",
                  status: "Active",
                },
                select: { warrantyid: true },
              });
              return {
                warrantyId: warranty.warrantyid,
                invoiceDetailId: detail.Invoice_Details,
                invoiceId: invoice.Invoiceid,
                productId: product.ProductId,
                branchAId: identities.branchA.branchId,
                branchBId: identities.branchB.branchId,
                branchAUserId: identities.branchA.userId,
                branchBUserId: identities.branchB.userId,
                warrantyCode,
                attemptedWarrantyCode,
              } satisfies WarrantyCreateOwnershipFixture;
            });
            manifest.warrantyCreateOwnershipFixture = fixture;
            try {
              await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
            } catch (error) {
              await ownedDb.$transaction([
                ownedDb.warranty.deleteMany({ where: { warrantyid: fixture.warrantyId } }),
                ownedDb.invoice_Details.deleteMany({
                  where: { Invoice_Details: fixture.invoiceDetailId },
                }),
                ownedDb.invoice.deleteMany({ where: { Invoiceid: fixture.invoiceId } }),
                ownedDb.product.deleteMany({ where: { ProductId: fixture.productId } }),
              ]);
              delete manifest.warrantyCreateOwnershipFixture;
              throw error;
            }
            return fixture;
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:read-warranty-create-ownership-fixture"() {
          const fixture = trackedWarrantyCreateOwnershipFixture();
          if (!fixture) throw new Error("No warranty create ownership fixture is tracked");
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const [warranty, attemptedWarranties] = await Promise.all([
              ownedDb.warranty.findUnique({
                where: { warrantyid: fixture.warrantyId },
                select: {
                  warrantyid: true,
                  warrantycode: true,
                  branchid: true,
                  status: true,
                  invoicedetailid: true,
                  ProductId: true,
                  userid: true,
                  startdate: true,
                  expirydate: true,
                },
              }),
              ownedDb.warranty.findMany({
                where: {
                  warrantycode: fixture.attemptedWarrantyCode,
                  invoicedetailid: fixture.invoiceDetailId,
                  ProductId: fixture.productId,
                },
                select: { warrantyid: true, warrantycode: true, branchid: true },
              }),
            ]);
            return { warranty, attemptedWarranties };
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:cleanup-warranty-create-ownership-fixture"() {
          const fixture = trackedWarrantyCreateOwnershipFixture();
          if (!fixture) {
            return {
              removed: false,
              integrityMismatch: false,
              absent: {
                warranty: true,
                invoiceDetail: true,
                invoice: true,
                product: true,
                attemptedWarranties: true,
              },
              ids: null,
            };
          }
          const suffix = fixture.warrantyCode.slice(-12);
          const fixtureName = `e2e warranty create ownership ${suffix}`;
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            const [warranty, detail, invoice, product, attemptedWarranties] = await Promise.all([
              ownedDb.warranty.findUnique({
                where: { warrantyid: fixture.warrantyId },
                select: {
                  userid: true,
                  invoicedetailid: true,
                  branchid: true,
                  warrantycode: true,
                  ProductId: true,
                  status: true,
                  startdate: true,
                  expirydate: true,
                },
              }),
              ownedDb.invoice_Details.findUnique({
                where: { Invoice_Details: fixture.invoiceDetailId },
                select: { Invoiceid: true, ProductId: true, quantity: true },
              }),
              ownedDb.invoice.findUnique({
                where: { Invoiceid: fixture.invoiceId },
                select: { UserId: true, Fullname: true },
              }),
              ownedDb.product.findUnique({
                where: { ProductId: fixture.productId },
                select: { Name: true },
              }),
              ownedDb.warranty.findMany({
                where: {
                  warrantycode: fixture.attemptedWarrantyCode,
                  invoicedetailid: fixture.invoiceDetailId,
                  ProductId: fixture.productId,
                },
                select: { warrantyid: true },
              }),
            ]);
            const integrityMismatch =
              !warranty ||
              !detail ||
              !invoice ||
              !product ||
              warranty.warrantycode !== fixture.warrantyCode ||
              warranty.branchid !== fixture.branchAId ||
              warranty.status !== "Active" ||
              warranty.startdate !== "2026-01-01" ||
              warranty.expirydate !== "2099-01-01" ||
              warranty.userid !== fixture.branchAUserId ||
              warranty.invoicedetailid !== fixture.invoiceDetailId ||
              warranty.ProductId !== fixture.productId ||
              detail.Invoiceid !== fixture.invoiceId ||
              detail.ProductId !== fixture.productId ||
              detail.quantity !== 1 ||
              invoice.UserId !== fixture.branchAUserId ||
              invoice.Fullname !== fixtureName ||
              product.Name !== fixtureName ||
              attemptedWarranties.length > 0;
            await ownedDb.$transaction([
              ownedDb.warranty.deleteMany({ where: { warrantyid: fixture.warrantyId } }),
              ownedDb.warranty.deleteMany({
                where: {
                  warrantycode: fixture.attemptedWarrantyCode,
                  invoicedetailid: fixture.invoiceDetailId,
                  ProductId: fixture.productId,
                },
              }),
              ownedDb.invoice_Details.deleteMany({
                where: { Invoice_Details: fixture.invoiceDetailId },
              }),
              ownedDb.invoice.deleteMany({ where: { Invoiceid: fixture.invoiceId } }),
              ownedDb.product.deleteMany({ where: { ProductId: fixture.productId } }),
            ]);
            const [warrantyCount, detailCount, invoiceCount, productCount, attemptedCount] =
              await Promise.all([
                ownedDb.warranty.count({ where: { warrantyid: fixture.warrantyId } }),
                ownedDb.invoice_Details.count({
                  where: { Invoice_Details: fixture.invoiceDetailId },
                }),
                ownedDb.invoice.count({ where: { Invoiceid: fixture.invoiceId } }),
                ownedDb.product.count({ where: { ProductId: fixture.productId } }),
                ownedDb.warranty.count({
                  where: {
                    warrantycode: fixture.attemptedWarrantyCode,
                    invoicedetailid: fixture.invoiceDetailId,
                    ProductId: fixture.productId,
                  },
                }),
              ]);
            const absent = {
              warranty: warrantyCount === 0,
              invoiceDetail: detailCount === 0,
              invoice: invoiceCount === 0,
              product: productCount === 0,
              attemptedWarranties: attemptedCount === 0,
            };
            if (Object.values(absent).some((isAbsent) => !isAbsent))
              throw new Error("Tracked warranty create ownership fixture cleanup was incomplete");
            delete manifest.warrantyCreateOwnershipFixture;
            await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
            return {
              removed: true,
              integrityMismatch,
              absent,
              ids: {
                warrantyId: fixture.warrantyId,
                invoiceDetailId: fixture.invoiceDetailId,
                invoiceId: fixture.invoiceId,
                productId: fixture.productId,
                attemptedWarrantyCode: fixture.attemptedWarrantyCode,
              },
            };
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:create-warranty-expiry-fixture"() {
          if (trackedWarrantyExpiryFixture())
            throw new Error("A warranty expiry fixture is already tracked");
          if (manifest.warrantyExpiryFixture !== undefined)
            throw new Error("A warranty expiry fixture is already tracked");
          const identities = await readWarrantyCreateBranchIdentities();
          const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            return await ownedDb.$transaction(async (tx) => {
              const priorExpiredActive = await tx.$queryRaw<Array<{ warrantyid: number }>>`
                SELECT "warrantyid"
                FROM "info"."warranty"
                WHERE "status" = 'Active'
                AND "expirydate" < ${new Date().toISOString()}
                ORDER BY "warrantyid"
              `;
              if (priorExpiredActive.length > 0) {
                throw new Error(
                  `The fresh owned database has ${priorExpiredActive.length} expired Active warranties`
                );
              }

              const createEntry = async (
                key: "branchA" | "branchB",
                branchId: number,
                userId: number
              ): Promise<WarrantyExpiryEntry> => {
                const letter = key === "branchA" ? "a" : "b";
                const productName = `e2e-warranty-expiry-${suffix}-${letter}-product`;
                const invoiceFullname = `e2e-warranty-expiry-${suffix}-${letter}-invoice`;
                const product = await tx.product.create({
                  data: { Name: productName },
                  select: { ProductId: true },
                });
                const invoice = await tx.invoice.create({
                  data: { Fullname: invoiceFullname, UserId: userId },
                  select: { Invoiceid: true },
                });
                const detail = await tx.invoice_Details.create({
                  data: {
                    Invoiceid: invoice.Invoiceid,
                    UserId: userId,
                    ProductId: product.ProductId,
                    quantity: 1,
                  },
                  select: { Invoice_Details: true },
                });
                const warrantyCode = `e2e-warranty-expiry-${letter}-${suffix}`;
                const warranty = await tx.warranty.create({
                  data: {
                    userid: userId,
                    invoicedetailid: detail.Invoice_Details,
                    branchid: branchId,
                    warrantycode: warrantyCode,
                    ProductId: product.ProductId,
                    startdate: "2000-01-01",
                    expirydate: "2000-01-02",
                    status: "Active",
                  },
                  select: { warrantyid: true },
                });
                return {
                  product: { id: product.ProductId, name: productName },
                  invoice: { id: invoice.Invoiceid, fullname: invoiceFullname, userId },
                  invoiceDetail: {
                    id: detail.Invoice_Details,
                    invoiceId: invoice.Invoiceid,
                    productId: product.ProductId,
                    quantity: 1,
                  },
                  warranty: {
                    id: warranty.warrantyid,
                    code: warrantyCode,
                    branchId,
                    userId,
                    productId: product.ProductId,
                    invoiceDetailId: detail.Invoice_Details,
                    startDate: "2000-01-01",
                    expiryDate: "2000-01-02",
                    status: "Active",
                  },
                };
              };

              const fixture = validateWarrantyExpiryFixture({
                suffix,
                branchA: await createEntry(
                  "branchA",
                  identities.branchA.branchId,
                  identities.branchA.userId
                ),
                branchB: await createEntry(
                  "branchB",
                  identities.branchB.branchId,
                  identities.branchB.userId
                ),
              });
              manifest.warrantyExpiryFixture = fixture;
              try {
                await persistWarrantyExpiryManifest();
              } catch (error) {
                delete manifest.warrantyExpiryFixture;
                throw error;
              }
              return fixture;
            });
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:read-warranty-expiry-fixture"() {
          const fixture = trackedWarrantyExpiryFixture();
          if (!fixture) throw new Error("No warranty expiry fixture is tracked");
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            return await ownedDb.warranty.findMany({
              where: {
                warrantyid: { in: [fixture.branchA.warranty.id, fixture.branchB.warranty.id] },
              },
              select: {
                warrantyid: true,
                warrantycode: true,
                branchid: true,
                userid: true,
                invoicedetailid: true,
                ProductId: true,
                startdate: true,
                expirydate: true,
                status: true,
              },
              orderBy: { warrantyid: "asc" },
            });
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:cleanup-warranty-expiry-fixture"() {
          const fixture = trackedWarrantyExpiryFixture();
          if (!fixture) {
            return {
              removed: false,
              absent: { warranties: true, invoiceDetails: true, invoices: true, products: true },
              ids: null,
            };
          }
          const warrantyIds = [fixture.branchA.warranty.id, fixture.branchB.warranty.id];
          const invoiceDetailIds = [
            fixture.branchA.invoiceDetail.id,
            fixture.branchB.invoiceDetail.id,
          ];
          const invoiceIds = [fixture.branchA.invoice.id, fixture.branchB.invoice.id];
          const productIds = [fixture.branchA.product.id, fixture.branchB.product.id];
          const ownedDb = await openOwnedDatabase(manifest.database);
          try {
            await ownedDb.$transaction([
              ownedDb.warranty.deleteMany({ where: { warrantyid: { in: warrantyIds } } }),
              ownedDb.invoice_Details.deleteMany({
                where: { Invoice_Details: { in: invoiceDetailIds } },
              }),
              ownedDb.invoice.deleteMany({ where: { Invoiceid: { in: invoiceIds } } }),
              ownedDb.product.deleteMany({ where: { ProductId: { in: productIds } } }),
            ]);
            const [warranties, invoiceDetails, invoices, products] = await Promise.all([
              ownedDb.warranty.count({ where: { warrantyid: { in: warrantyIds } } }),
              ownedDb.invoice_Details.count({
                where: { Invoice_Details: { in: invoiceDetailIds } },
              }),
              ownedDb.invoice.count({ where: { Invoiceid: { in: invoiceIds } } }),
              ownedDb.product.count({ where: { ProductId: { in: productIds } } }),
            ]);
            const absent = {
              warranties: warranties === 0,
              invoiceDetails: invoiceDetails === 0,
              invoices: invoices === 0,
              products: products === 0,
            };
            if (Object.values(absent).some((isAbsent) => !isAbsent))
              throw new Error("Tracked warranty expiry fixture cleanup was incomplete");
            delete manifest.warrantyExpiryFixture;
            try {
              await persistWarrantyExpiryManifest();
            } catch (error) {
              manifest.warrantyExpiryFixture = fixture;
              throw error;
            }
            return {
              removed: true,
              absent,
              ids: { warrantyIds, invoiceDetailIds, invoiceIds, productIds },
            };
          } finally {
            await ownedDb.$disconnect();
          }
        },
        async "admin:expired-access-token"(role: string) {
          if (!roles.has(role) || !manifest.accounts[role]) throw new Error("Unknown test role");
          const account = manifest.accounts[role];
          const tokenRole =
            role === "admin" || role === "admin2"
              ? "Admin"
              : role === "public"
                ? "Public"
                : "Branch";
          return new SignJWT({
            userId: account.userId,
            username: account.username,
            role: tokenRole,
          })
            .setProtectedHeader({ alg: "HS256" })
            .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
            .sign(new TextEncoder().encode(manifest.jwtSecret));
        },
      });
      return config;
    },
  },
});
