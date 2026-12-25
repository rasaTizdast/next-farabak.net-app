import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(process.cwd(), "src") } },
  test: {
    environment: "node",
    include: ["scripts/admin-e2e/auth-db.test.ts"],
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
