import assert from "node:assert/strict";
import { test } from "node:test";

import { validateEnvironment } from "./guard.mjs";

const valid = {
  appOrigin: "http://127.0.0.1:3100",
  databaseUrl: "postgresql://test:test@127.0.0.1:5432/farabak_app_test_admin_run123_worker1",
  runId: "run123",
  workerId: "worker1",
  databasePort: "5432",
  marker: { runId: "run123", workerId: "worker1" },
  services: { storage: "http://127.0.0.1:9000", mail: "http://localhost:8025" },
};

test("accepts the exact owned local environment", () => {
  assert.doesNotThrow(() => validateEnvironment(valid));
});

for (const [name, change] of [
  ["remote application", { appOrigin: "https://example.com" }],
  [
    "remote database",
    { databaseUrl: "postgresql://test:test@example.com/farabak_app_test_admin_run123_worker1" },
  ],
  ["wrong database", { databaseUrl: "postgresql://test:test@localhost:5432/farabak_dev" }],
  [
    "wrong database port",
    { databaseUrl: "postgresql://test:test@localhost:5433/farabak_app_test_admin_run123_worker1" },
  ],
  [
    "remote service",
    { services: { storage: "https://example.com", mail: "http://localhost:8025" } },
  ],
  ["missing marker", { marker: null }],
  ["wrong worker", { marker: { runId: "run123", workerId: "worker2" } }],
  ["missing service", { services: { storage: "http://localhost:9000" } }],
]) {
  test(`rejects ${name}`, () => {
    assert.throws(() => validateEnvironment({ ...valid, ...change }));
  });
}
