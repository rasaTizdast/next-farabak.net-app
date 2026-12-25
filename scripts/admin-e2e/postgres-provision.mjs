import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import bcrypt from "bcryptjs";

import { openOwnedDatabase } from "./owned-db.mjs";

const runFile = promisify(execFile);
const require = createRequire(import.meta.url);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const systemKeys = [
  "PATH",
  "Path",
  "SystemRoot",
  "SYSTEMROOT",
  "ComSpec",
  "PATHEXT",
  "TEMP",
  "TMP",
  "WINDIR",
];

async function freeLoopbackPort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const address = listener.address();
  if (!address || typeof address === "string") throw new Error("Could not reserve a test port");
  await new Promise((resolve, reject) =>
    listener.close((error) => (error ? reject(error) : resolve()))
  );
  return String(address.port);
}

// Creates a fresh cluster only. Its marker allows removal of only this owned test directory.
export async function provisionPostgres({ binDirectory, workerId }) {
  if (
    typeof binDirectory !== "string" ||
    !path.isAbsolute(binDirectory) ||
    !/^[a-z0-9]{1,12}$/.test(workerId ?? "")
  ) {
    throw new Error("Invalid disposable PostgreSQL settings");
  }
  const env = Object.create(null);
  for (const key of systemKeys)
    if (typeof process.env[key] === "string") env[key] = process.env[key];
  const executable = (name) =>
    path.join(binDirectory, process.platform === "win32" ? `${name}.exe` : name);
  const exec = (name, args) => {
    if (name !== "pg_ctl") {
      return runFile(executable(name), args, {
        env,
        timeout: 60000,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
      });
    }
    // PostgreSQL may inherit stdout/stderr on Windows; pipes can remain open after pg_ctl exits.
    return new Promise((resolve, reject) => {
      const child = spawn(executable(name), args, { env, stdio: "ignore", windowsHide: true });
      const timeout = setTimeout(() => child.kill(), 60000);
      child.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.once("exit", (code) => {
        clearTimeout(timeout);
        if (code === 0) resolve();
        else reject(new Error("PostgreSQL control command failed"));
      });
    });
  };
  const root = await mkdtemp(path.join(tmpdir(), "farabak-admin-owned-"));
  const dataDirectory = path.join(root, "data");
  const runId = randomBytes(12).toString("hex");
  const name = `farabak_app_test_admin_${runId}_${workerId}`;
  const commentsName = `farabak_comments_test_${runId}_${workerId}`;
  const ownerMarker = path.join(root, "admin-e2e-owner.json");
  const ownership = { runId, workerId, dataDirectory };
  await writeFile(ownerMarker, JSON.stringify(ownership), { flag: "wx", mode: 0o600 });
  let port;
  let startAttempted = false;
  let stopped = false;
  let removed = false;
  const stop = async () => {
    if (stopped) return;
    if (!startAttempted) {
      stopped = true;
      return;
    }
    await exec("pg_ctl", ["-D", dataDirectory, "-m", "fast", "-w", "stop"]);
    stopped = true;
  };
  const remove = async () => {
    if (removed) return;
    if (!stopped) throw new Error("Owned PostgreSQL directory cannot be removed before shutdown");
    const [resolvedTemp, resolvedRoot] = await Promise.all([realpath(tmpdir()), realpath(root)]);
    if (
      path.dirname(resolvedRoot) !== resolvedTemp ||
      !/^farabak-admin-owned-[A-Za-z0-9]+$/.test(path.basename(resolvedRoot))
    ) {
      throw new Error("Owned PostgreSQL directory path failed validation");
    }
    let marker;
    try {
      marker = JSON.parse(await readFile(path.join(resolvedRoot, "admin-e2e-owner.json"), "utf8"));
    } catch (error) {
      throw new Error("Owned PostgreSQL directory marker could not be verified", { cause: error });
    }
    if (
      marker.runId !== ownership.runId ||
      marker.workerId !== ownership.workerId ||
      marker.dataDirectory !== dataDirectory
    ) {
      throw new Error("Owned PostgreSQL directory marker did not match this run");
    }
    await rm(resolvedRoot, { recursive: true, force: false });
    removed = true;
  };
  try {
    port = await freeLoopbackPort();
    await exec("initdb", [
      "-D",
      dataDirectory,
      "-U",
      "adminprobe",
      "-A",
      "trust",
      "--no-locale",
      "-E",
      "UTF8",
    ]);
    startAttempted = true;
    await exec("pg_ctl", [
      "-D",
      dataDirectory,
      "-l",
      path.join(root, "postgres.log"),
      "-o",
      `-h 127.0.0.1 -p ${port}`,
      "-w",
      "start",
    ]);
    await exec("createdb", [
      "-h",
      "127.0.0.1",
      "-p",
      port,
      "-U",
      "adminprobe",
      "-T",
      "template0",
      name,
    ]);
    await exec("createdb", [
      "-h",
      "127.0.0.1",
      "-p",
      port,
      "-U",
      "adminprobe",
      "-T",
      "template0",
      commentsName,
    ]);
    const sql = `CREATE TABLE public.admin_test_marker (run_id text NOT NULL, worker_id text NOT NULL); INSERT INTO public.admin_test_marker VALUES ('${runId}', '${workerId}');`;
    await exec("psql", [
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-h",
      "127.0.0.1",
      "-p",
      port,
      "-U",
      "adminprobe",
      "-d",
      name,
      "-c",
      sql,
    ]);
    const settings = {
      databaseUrl: `postgresql://adminprobe@127.0.0.1:${port}/${name}`,
      commentsDatabaseUrl: `postgresql://adminprobe@127.0.0.1:${port}/${commentsName}`,
      port,
      runId,
      workerId,
      dataDirectory,
    };
    const verified = await openOwnedDatabase(settings);
    await verified.$disconnect();
    let bootstrapAttempted = false;
    let bootstrapComplete = false;
    const bootstrap = async () => {
      if (stopped || bootstrapAttempted) throw new Error("Database bootstrap is unavailable");
      bootstrapAttempted = true;
      const client = await openOwnedDatabase(settings);
      try {
        const existing = await client.$queryRawUnsafe(
          "SELECT nspname FROM pg_namespace WHERE nspname IN ('blog','info','member','project','support','company_activity','contact_us','farabak_net_technomi','landing_page')"
        );
        if (existing.length !== 0) throw new Error("Database is not empty");
      } finally {
        await client.$disconnect();
      }
      const schemaFile = path.join(root, "schema.prisma");
      await copyFile(
        path.join(projectRoot, "prisma", "schema.prisma"),
        schemaFile,
        constants.COPYFILE_EXCL
      );
      await runFile(
        process.execPath,
        [
          require.resolve("prisma/build/index.js"),
          "db",
          "push",
          "--schema",
          schemaFile,
          "--skip-generate",
        ],
        {
          cwd: root,
          env: { ...env, DATABASE_URL: settings.databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: "1" },
          timeout: 120000,
          maxBuffer: 1024 * 1024,
          windowsHide: true,
        }
      );
      for (const file of ["2026-11-23-contact-submissions.sql", "2026-11-23-public-comments.sql"]) {
        await exec("psql", [
          "-X",
          "-v",
          "ON_ERROR_STOP=1",
          "--single-transaction",
          "-h",
          "127.0.0.1",
          "-p",
          port,
          "-U",
          "adminprobe",
          "-d",
          name,
          "-f",
          path.join(projectRoot, "prisma", "sql", file),
        ]);
      }
      // Prisma creates the table before the SQL script; its CREATE TABLE IF NOT EXISTS
      // cannot add the two SQL-only checks to an existing table.
      const checks = `ALTER TABLE support."PublicComment"
        ADD CONSTRAINT "PublicComment_exactly_one_target_check" CHECK (("blogId" IS NULL) <> ("productId" IS NULL)),
        ADD CONSTRAINT "PublicComment_no_self_reply_check" CHECK ("parentId" <> id);`;
      await exec("psql", [
        "-X",
        "-v",
        "ON_ERROR_STOP=1",
        "--single-transaction",
        "-h",
        "127.0.0.1",
        "-p",
        port,
        "-U",
        "adminprobe",
        "-d",
        name,
        "-c",
        checks,
      ]);
      const checked = await openOwnedDatabase(settings);
      try {
        const schemas = await checked.$queryRawUnsafe(
          "SELECT nspname FROM pg_namespace WHERE nspname IN ('blog','info','member','project','support','company_activity','contact_us','farabak_net_technomi','landing_page')"
        );
        const constraints = await checked.$queryRawUnsafe(
          "SELECT conname FROM pg_constraint WHERE conrelid = 'support.\"PublicComment\"'::regclass AND conname IN ('PublicComment_exactly_one_target_check','PublicComment_no_self_reply_check')"
        );
        if (schemas.length !== 9 || constraints.length !== 2)
          throw new Error("Schema verification failed");
      } finally {
        await checked.$disconnect();
      }
      bootstrapComplete = true;
    };
    let seedAttempted = false;
    let fixtures;
    let cleaned = false;
    const seedAccess = async () => {
      if (stopped || !bootstrapComplete || seedAttempted)
        throw new Error("Access fixture setup is unavailable");
      seedAttempted = true;
      const definitions = [
        ["admin", "Admin", 0],
        ["admin2", "Admin", 0],
        ["branchA", "Branch", 1],
        ["branchB", "Branch", 1],
        ["branchless", "Branch", 0],
        ["multiBranch", "Branch", 2],
        ["public", "Public", 0],
      ];
      const prepared = await Promise.all(
        definitions.map(async ([key, role, branchCount]) => {
          const password = randomBytes(18).toString("hex");
          const phoneSuffix = String(
            Number.parseInt(randomBytes(4).toString("hex"), 16) % 1e9
          ).padStart(9, "0");
          return {
            key,
            role,
            branchCount,
            password,
            phoneNumber: `09${phoneSuffix}`,
            hash: await bcrypt.hash(password, 4),
          };
        })
      );
      const client = await openOwnedDatabase(settings);
      try {
        fixtures = await client.$transaction(async (tx) => {
          if (
            (await tx.client.count()) ||
            (await tx.password.count()) ||
            (await tx.branch.count())
          ) {
            throw new Error("Access fixture tables are not empty");
          }
          const result = {};
          for (const item of prepared) {
            const username = `qa_${item.key}_${runId.slice(0, 8)}`;
            const user = await tx.client.create({
              data: {
                Username: username,
                FirstName: `QA ${item.key}`,
                LastName: runId.slice(0, 6),
                PhoneNumber: item.phoneNumber,
                Role: item.role,
                Password: { create: { Password1: item.hash, Active: true } },
              },
              select: { UserID: true, Password: { select: { PasswordId: true } } },
            });
            const branchIds = [];
            for (let index = 0; index < item.branchCount; index++) {
              const branch = await tx.branch.create({
                data: { UserID: user.UserID, name: `qa_${item.key}_${index}_${runId}` },
                select: { branchid: true },
              });
              branchIds.push(branch.branchid);
            }
            result[item.key] = {
              key: item.key,
              username,
              password: item.password,
              phoneNumber: item.phoneNumber,
              userId: user.UserID,
              passwordId: user.Password[0].PasswordId,
              passwordIds: [user.Password[0].PasswordId],
              branchIds,
            };
          }
          return result;
        });
        return structuredClone(fixtures);
      } finally {
        await client.$disconnect();
      }
    };
    const cleanupAccess = async (trackedPasswordIds = {}, trackedComments = []) => {
      if (stopped || !fixtures) throw new Error("Access fixture cleanup is unavailable");
      if (cleaned) return;
      if (
        !Array.isArray(trackedComments) ||
        trackedComments.some(
          (item) =>
            !item ||
            !Number.isSafeInteger(item.id) ||
            item.id <= 0 ||
            (item.blogId !== null && (!Number.isSafeInteger(item.blogId) || item.blogId <= 0)) ||
            (item.parentId !== undefined &&
              item.parentId !== null &&
              (!Number.isSafeInteger(item.parentId) || item.parentId <= 0)) ||
            typeof item.body !== "string" ||
            item.body.length === 0 ||
            item.body.length > 2000
        ) ||
        new Set(trackedComments.map((item) => item.id)).size !== trackedComments.length
      ) {
        throw new Error("Tracked comment fixture IDs are invalid");
      }
      const values = Object.values(fixtures);
      const userIds = values.map((item) => item.userId);
      const passwordIdsByUser = values.map((item) => {
        const ids = trackedPasswordIds[item.key] ?? item.passwordIds ?? [item.passwordId];
        if (
          !Array.isArray(ids) ||
          !ids.includes(item.passwordId) ||
          ids.some((id) => !Number.isSafeInteger(id)) ||
          new Set(ids).size !== ids.length
        ) {
          throw new Error("Tracked password fixture IDs are invalid");
        }
        return [item.userId, ids];
      });
      const passwordIds = passwordIdsByUser.flatMap(([, ids]) => ids);
      const branchIds = values.flatMap((item) => item.branchIds);
      const client = await openOwnedDatabase(settings);
      try {
        await client.$transaction(async (tx) => {
          const trackedCommentIds = trackedComments.map((item) => item.id);
          const [
            passwords,
            branches,
            stocks,
            warranties,
            invoices,
            comments,
            trackedRows,
            replies,
          ] = await Promise.all([
            tx.password.findMany({
              where: { UserId: { in: userIds } },
              select: { PasswordId: true, UserId: true },
            }),
            tx.branch.findMany({ where: { UserID: { in: userIds } }, select: { branchid: true } }),
            tx.branchproduct.count({ where: { branchid: { in: branchIds } } }),
            tx.warranty.count({
              where: { OR: [{ userid: { in: userIds } }, { branchid: { in: branchIds } }] },
            }),
            tx.invoice.count({ where: { UserId: { in: userIds } } }),
            tx.publicComment.findMany({
              where: { OR: [{ actorId: { in: userIds } }, { reviewerId: { in: userIds } }] },
              select: { id: true },
            }),
            trackedCommentIds.length
              ? tx.publicComment.findMany({
                  where: { id: { in: trackedCommentIds } },
                  select: { id: true, blogId: true, parentId: true, body: true },
                })
              : Promise.resolve([]),
            trackedCommentIds.length
              ? tx.publicComment.findMany({
                  where: { parentId: { in: trackedCommentIds } },
                  select: { id: true, blogId: true, parentId: true, body: true },
                })
              : Promise.resolve([]),
          ]);
          const sameIds = (actual, expected) =>
            actual.length === expected.length && actual.every((id) => expected.includes(id));
          const passwordMismatch =
            !sameIds(
              passwords.map((item) => item.PasswordId),
              passwordIds
            ) ||
            passwordIdsByUser.some(([userId, ids]) => {
              const actual = passwords
                .filter((item) => item.UserId === userId)
                .map((item) => item.PasswordId);
              return !sameIds(actual, ids);
            });
          const branchMismatch = !sameIds(
            branches.map((item) => item.branchid),
            branchIds
          );
          const trackedCommentMismatch =
            trackedRows.length !== trackedComments.length ||
            trackedComments.some((expected) => {
              const actual = trackedRows.find((item) => item.id === expected.id);
              return (
                !actual ||
                actual.blogId !== expected.blogId ||
                actual.parentId !== (expected.parentId ?? null) ||
                actual.body !== expected.body
              );
            });
          const trackedCommentIdSet = new Set(trackedCommentIds);
          const untrackedComments = comments.filter((item) => !trackedCommentIdSet.has(item.id));
          const trackedReplies = trackedComments.filter((item) => item.parentId != null);
          const untrackedReplies = replies.filter((item) => !trackedCommentIdSet.has(item.id));
          const trackedReplyMismatch =
            replies.length !== trackedReplies.length ||
            trackedReplies.some(
              (expected) =>
                !trackedCommentIdSet.has(expected.parentId) ||
                !replies.some(
                  (actual) =>
                    actual.id === expected.id &&
                    actual.blogId === expected.blogId &&
                    actual.parentId === expected.parentId &&
                    actual.body === expected.body
                )
            );
          if (
            passwordMismatch ||
            branchMismatch ||
            stocks ||
            warranties ||
            invoices ||
            untrackedComments.length ||
            trackedCommentMismatch ||
            untrackedReplies.length ||
            trackedReplyMismatch
          ) {
            throw new Error(
              [
                "Access fixtures have untracked dependents",
                passwordMismatch &&
                  `password mismatch (expected ${passwordIds.length}, found ${passwords.length})`,
                branchMismatch &&
                  `branch mismatch (expected ${branchIds.length}, found ${branches.length})`,
                stocks && `${stocks} branch stock rows`,
                warranties && `${warranties} warranty rows`,
                invoices && `${invoices} invoice rows`,
                untrackedComments.length && `${untrackedComments.length} untracked comment rows`,
                trackedCommentMismatch && "tracked comment mismatch",
                untrackedReplies.length && `${untrackedReplies.length} untracked comment replies`,
                trackedReplyMismatch && "tracked comment reply mismatch",
              ]
                .filter(Boolean)
                .join(": ")
            );
          }
          if (trackedComments.length) {
            const deleteExactComments = (items) =>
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
            const deletedReplies = await deleteExactComments(trackedReplies);
            const deletedRoots = await deleteExactComments(
              trackedComments.filter((item) => item.parentId == null)
            );
            if (deletedReplies.count + deletedRoots.count !== trackedComments.length)
              throw new Error("Tracked test comments changed during cleanup");
          }
          await tx.branch.deleteMany({ where: { branchid: { in: branchIds } } });
          await tx.password.deleteMany({ where: { PasswordId: { in: passwordIds } } });
          await tx.client.deleteMany({ where: { UserID: { in: userIds } } });
        });
        cleaned = true;
      } finally {
        await client.$disconnect();
      }
    };
    return { ...settings, root, stop, remove, bootstrap, seedAccess, cleanupAccess };
  } catch (error) {
    if (startAttempted) {
      try {
        await stop();
      } catch (stopError) {
        throw new AggregateError(
          [error, stopError],
          `Provisioning and shutdown failed; inspect owned directory: ${root}`
        );
      }
    } else {
      await stop();
    }
    await remove();
    throw new Error(`Disposable PostgreSQL provisioning failed; owned directory: ${root}`, {
      cause: error,
    });
  }
}
