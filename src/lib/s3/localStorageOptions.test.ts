import { afterEach, describe, expect, it, vi } from "vitest";

import { localStorageOptions } from "./localStorageOptions";

afterEach(() => vi.unstubAllEnvs());

describe("isolated storage addressing", () => {
  it("keeps SDK defaults without an explicit test flag", () => {
    vi.stubEnv("ADMIN_E2E_S3_PATH_STYLE", "");
    expect(localStorageOptions()).toEqual({});
  });
  it("uses path addressing for an explicit loopback endpoint", () => {
    vi.stubEnv("ADMIN_E2E_S3_PATH_STYLE", "1");
    vi.stubEnv("LIARA_ENDPOINT", "http://127.0.0.1:9999");
    expect(localStorageOptions()).toEqual({ s3ForcePathStyle: true });
  });
  it.each(["https://example.com", "http://127.0.0.1:9999/?x=1", "not-a-url"])(
    "refuses unsafe test storage endpoint %s",
    (endpoint) => {
      vi.stubEnv("ADMIN_E2E_S3_PATH_STYLE", "1");
      vi.stubEnv("LIARA_ENDPOINT", endpoint);
      expect(() => localStorageOptions()).toThrow();
    }
  );
});
