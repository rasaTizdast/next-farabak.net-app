import assert from "node:assert/strict";
import { test } from "node:test";
import { makeStorageCorsConfig } from "./storage-cors.mjs";

test("accepts only a local HTTP origin with an explicit port", () => {
  assert.match(
    makeStorageCorsConfig("http://127.0.0.1:3100"),
    /<AllowedOrigin>http:\/\/127\.0\.0\.1:3100<\/AllowedOrigin>/
  );
  for (const origin of [
    "https://example.com",
    "http://localhost",
    "http://127.0.0.1:3100/path",
    "http://user@localhost:3100",
    "http://localhost:3100/?x=1",
  ]) {
    assert.throws(() => makeStorageCorsConfig(origin));
  }
});
