import { describe, expect, it } from "vitest";

import { getWarrantyBranchCode } from "./warranty-branch-code-format";

describe("getWarrantyBranchCode", () => {
  it("uses the branch location when one is set", () => {
    expect(getWarrantyBranchCode({ name: "Tehran Branch", location: "TH" })).toBe("TH");
  });

  it("uses the first two uppercase branch-name characters when location is empty", () => {
    expect(getWarrantyBranchCode({ name: "qa_branchA_0", location: null })).toBe("QA");
  });
});
