import { describe, expect, it } from "vitest";
import { DEFAULT_ZIP_LIMITS } from "./index";

describe("DEFAULT_ZIP_LIMITS", () => {
  it("never allows more expanded data than the free-tier page size", () => {
    expect(DEFAULT_ZIP_LIMITS.maxExpandedBytes).toBeLessThanOrEqual(100 * 1024 * 1024);
  });
});
