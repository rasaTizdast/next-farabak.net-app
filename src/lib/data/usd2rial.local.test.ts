// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

import { getUsdToRialRate } from "./usd2rial";
import { startCurrencyService } from "../../../scripts/admin-e2e/services.mjs";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

let service: Awaited<ReturnType<typeof startCurrencyService>> | undefined;
afterEach(async () => {
  vi.unstubAllEnvs();
  await service?.close();
  service = undefined;
});

it("reads a deterministic rate from the isolated harness service", async () => {
  service = await startCurrencyService({ rate: 123456 });
  vi.stubEnv("ADMIN_E2E_CURRENCY_URL", service.url);
  await expect(getUsdToRialRate()).resolves.toEqual({ rate: 123456 });
});
