import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));

const { pageLimitMessage, uploadRateMessage } = await import("./quotas");

describe("quota messages", () => {
  it("allows pages below the limit and blocks at it", () => {
    expect(pageLimitMessage(2, 3)).toBeNull();
    expect(pageLimitMessage(3, 3)).toMatch(/up to 3 pages/);
  });

  it("allows uploads below the hourly limit and blocks at it", () => {
    expect(uploadRateMessage(9, 10)).toBeNull();
    expect(uploadRateMessage(10, 10)).toMatch(/10 uploads in the last hour/);
  });
});
