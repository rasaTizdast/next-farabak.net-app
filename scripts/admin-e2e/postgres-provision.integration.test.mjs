import assert from "node:assert/strict";
import { connect } from "node:net";
import { access } from "node:fs/promises";
import { test } from "node:test";

import bcrypt from "bcryptjs";

import { openOwnedDatabase } from "./owned-db.mjs";
import { provisionPostgres } from "./postgres-provision.mjs";

test("provisions and stops a newly owned PostgreSQL cluster", { timeout: 120000 }, async () => {
  const binDirectory = process.env.ADMIN_E2E_POSTGRES_BIN;
  if (!binDirectory) throw new Error("Explicit PostgreSQL binaries directory is required");
  const db = await provisionPostgres({ binDirectory, workerId: "smoke" });
  await assert.rejects(db.remove(), /before shutdown/);
  try {
    await assert.rejects(db.seedAccess(), /unavailable/);
    await db.bootstrap();
    await assert.rejects(db.bootstrap(), /unavailable/);
    const accounts = await db.seedAccess();
    assert.deepEqual(
      Object.keys(accounts).sort(),
      ["admin", "admin2", "branchA", "branchB", "branchless", "multiBranch", "public"].sort()
    );
    assert.equal(accounts.branchA.branchIds.length, 1);
    assert.equal(accounts.branchB.branchIds.length, 1);
    assert.equal(accounts.branchless.branchIds.length, 0);
    assert.equal(accounts.multiBranch.branchIds.length, 2);
    assert.equal(new Set(Object.values(accounts).map((account) => account.password)).size, 7);
    await assert.rejects(db.seedAccess(), /unavailable/);
    const client = await openOwnedDatabase(db);
    try {
      const rows = await client.$queryRawUnsafe(
        "SELECT count(*)::int AS count FROM public.admin_test_marker"
      );
      assert.equal(rows[0].count, 1);
      const tables = await client.$queryRawUnsafe(
        "SELECT to_regclass('support.\"PublicComment\"')::text AS comments, to_regclass('contact_us.\"ContactSubmission\"')::text AS contacts"
      );
      assert.ok(tables[0].comments);
      assert.ok(tables[0].contacts);
      await assert.rejects(
        client.$executeRawUnsafe(
          "INSERT INTO support.\"PublicComment\" (\"displayName\", body, presentation) VALUES ('test', 'test', 'MEMBER')"
        )
      );
      const comments = await client.$queryRawUnsafe(
        'SELECT count(*)::int AS count FROM support."PublicComment"'
      );
      assert.equal(comments[0].count, 0);
      assert.equal(await client.client.count(), 7);
      const admin = await client.client.findUnique({
        where: { UserID: accounts.admin.userId },
        include: { Password: true },
      });
      assert.equal(admin.Role, "Admin");
      assert.equal(
        await bcrypt.compare(accounts.admin.password, admin.Password[0].Password1),
        true
      );
      const extra = await client.password.create({
        data: { UserId: accounts.admin.userId, Password1: "test-owned-extra", Active: false },
      });
      const testCategory = await client.categories.create({
        data: { name: "test-owned comment category", slug: "test-owned-comment-category" },
      });
      const testBlog = await client.blogs.create({
        data: {
          title: "test-owned comment article",
          SEO_Title: "test-owned comment article",
          slug: "test-owned-comment-article",
          content: "test-owned content",
          SEO_description: "test-owned content",
        },
      });
      const dependentComment = await client.publicComment.create({
        data: {
          blogId: testBlog.id,
          actorId: accounts.admin.userId,
          displayName: "test-owned",
          body: "test-owned dependent comment",
          presentation: "ALIAS",
        },
      });
      await assert.rejects(db.cleanupAccess(), /password mismatch/);
      assert.equal(await client.client.count(), 7);
      const trackedPasswordIds = Object.fromEntries(
        Object.entries(accounts).map(([role, account]) => [role, [...account.passwordIds]])
      );
      trackedPasswordIds.admin.push(extra.PasswordId);
      await assert.rejects(db.cleanupAccess(trackedPasswordIds), /1 untracked comment rows/);
      await db.cleanupAccess(trackedPasswordIds, [
        { id: dependentComment.id, blogId: testBlog.id, body: dependentComment.body },
      ]);
      assert.equal(await client.publicComment.count({ where: { id: dependentComment.id } }), 0);
      await client.blogs.delete({ where: { id: testBlog.id } });
      await client.categories.delete({ where: { id: testCategory.id } });
    } finally {
      await client.$disconnect();
    }
    await db.cleanupAccess();
    const clean = await openOwnedDatabase(db);
    try {
      assert.equal(await clean.client.count(), 0);
      assert.equal(await clean.password.count(), 0);
      assert.equal(await clean.branch.count(), 0);
    } finally {
      await clean.$disconnect();
    }
  } finally {
    await db.stop();
    await db.stop();
    await db.remove();
    await db.remove();
  }
  await assert.rejects(access(db.root));
  await assert.rejects(
    new Promise((resolve, reject) => {
      const socket = connect({ host: "127.0.0.1", port: Number(db.port) });
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("error", reject);
    })
  );
});
