import { describe, expect, it } from "vitest";

import { isBlogQrAccessAllowed } from "./blog-qr-access";

const now = new Date("2026-12-02T12:00:00.000Z");
const expiredAt = new Date(now.getTime() - 60_000).toISOString();

describe("blog QR expiry access", () => {
  it("restores public access to a Published article after QR expiry", () => {
    expect(
      isBlogQrAccessAllowed({
        status: "Published",
        qrCodeKey: "expired-key",
        qrCodeExpiry: expiredAt,
        suppliedKey: null,
        now,
      })
    ).toBe(true);
  });

  it("does not restore access to a Draft article after QR expiry", () => {
    expect(
      isBlogQrAccessAllowed({
        status: "Draft",
        qrCodeKey: "expired-key",
        qrCodeExpiry: expiredAt,
        suppliedKey: "expired-key",
        now,
      })
    ).toBe(false);
  });

  it("keeps malformed expiry values closed", () => {
    expect(
      isBlogQrAccessAllowed({
        status: "Published",
        qrCodeKey: "invalid-key",
        qrCodeExpiry: "not-a-date",
        suppliedKey: null,
        now,
      })
    ).toBe(false);
  });
});
