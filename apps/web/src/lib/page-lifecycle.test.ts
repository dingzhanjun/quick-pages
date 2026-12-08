import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("./storage", () => ({}));

const { computeExpiresAt, pageEntry } = await import("./page-lifecycle");

describe("computeExpiresAt", () => {
  const approved = new Date("2026-12-01T10:00:00Z");

  it.each([
    ["24h", "2026-12-02T10:00:00.000Z"],
    ["7d", "2026-12-08T10:00:00.000Z"],
    ["30d", "2026-12-31T10:00:00.000Z"],
  ] as const)("%s → %s", (lifetime, expected) => {
    expect(computeExpiresAt(lifetime, approved)?.toISOString()).toBe(expected);
  });

  it("returns null for pages kept until deleted", () => {
    expect(computeExpiresAt("forever", approved)).toBeNull();
  });
});

describe("pageEntry", () => {
  const base = {
    id: "p1",
    liveDeployId: "d1",
    expiresAt: null,
    passwordHash: null,
    passwordVersion: 0,
  } as unknown as Parameters<typeof pageEntry>[0];

  it("is null until a deploy is live", () => {
    expect(pageEntry({ ...base, liveDeployId: null })).toBeNull();
  });

  it("carries expiry and password", () => {
    expect(
      pageEntry({ ...base, expiresAt: new Date(5000), passwordHash: "h", passwordVersion: 3 }),
    ).toEqual({
      pageId: "p1",
      deployId: "d1",
      expiresAt: 5000,
      password: { hash: "h", version: 3 },
    });
  });
});
