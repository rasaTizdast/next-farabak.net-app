import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { openOwnedDatabase } from "./owned-db.mjs";

const settings = {
  databaseUrl: "postgresql://test:test@127.0.0.1:5544/farabak_app_test_admin_run123_worker1",
  port: "5544",
  runId: "run123",
  workerId: "worker1",
  dataDirectory: process.cwd(),
};
function fakeClient(marker, directory) {
  let disconnected = false;
  return {
    get disconnected() {
      return disconnected;
    },
    async $queryRawUnsafe(query) {
      if (query.includes("admin_test_marker")) return marker;
      if (query === "SHOW data_directory") return [{ data_directory: directory }];
      throw new Error("unexpected query");
    },
    async $disconnect() {
      disconnected = true;
    },
  };
}
const correct = [
  { database: "farabak_app_test_admin_run123_worker1", run_id: "run123", worker_id: "worker1" },
];

test("verifies exact marker and server data directory", async () => {
  const client = fakeClient(correct, process.cwd());
  assert.equal(await openOwnedDatabase(settings, { createClient: () => client }), client);
  assert.equal(client.disconnected, false);
});
test("rejects remote settings before opening a client", async () => {
  let opened = false;
  await assert.rejects(
    openOwnedDatabase(
      { ...settings, databaseUrl: "postgresql://example.com/db" },
      {
        createClient: () => {
          opened = true;
        },
      }
    )
  );
  assert.equal(opened, false);
});
for (const [name, marker, directory] of [
  ["wrong marker", [{ ...correct[0], worker_id: "other" }], process.cwd()],
  ["duplicate marker", [...correct, ...correct], process.cwd()],
  ["wrong data directory", correct, path.parse(process.cwd()).root],
]) {
  test(`disconnects when ${name} fails verification`, async () => {
    const client = fakeClient(marker, directory);
    await assert.rejects(openOwnedDatabase(settings, { createClient: () => client }));
    assert.equal(client.disconnected, true);
  });
}
