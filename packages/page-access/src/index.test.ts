import { describe, expect, it } from "vitest";
import {
  hashPagePassword,
  signPasswordGrant,
  signPreviewGrant,
  verifyPagePassword,
  verifyPasswordGrant,
  verifyPreviewGrant,
} from "./index";

const SECRET = "x".repeat(40);
const grant = { slug: "trip", pageId: "p1", deployId: "d1" };
const later = Date.now() + 60_000;

describe("page passwords", () => {
  it("verifies the right password only", async () => {
    const hash = await hashPagePassword(SECRET, "p1", "sakura");
    expect(await verifyPagePassword(SECRET, "p1", "sakura", hash)).toBe(true);
    expect(await verifyPagePassword(SECRET, "p1", "Sakura", hash)).toBe(false);
  });

  it("binds hashes to the page and the secret", async () => {
    const hash = await hashPagePassword(SECRET, "p1", "sakura");
    expect(await hashPagePassword(SECRET, "p2", "sakura")).not.toBe(hash);
    expect(await verifyPagePassword("y".repeat(40), "p1", "sakura", hash)).toBe(false);
  });
});

describe("signed grants", () => {
  it("round-trips a preview grant", async () => {
    const token = await signPreviewGrant(SECRET, grant, later);
    expect(await verifyPreviewGrant(SECRET, token)).toEqual(grant);
  });

  it("rejects expired, tampered or foreign tokens", async () => {
    const token = await signPreviewGrant(SECRET, grant, later);
    const [body, sig] = token.split(".");
    const forged = btoa(JSON.stringify({ ...grant, deployId: "d2", exp: later })).replace(
      /=+$/,
      "",
    );
    expect(await verifyPreviewGrant(SECRET, token, later + 1)).toBeNull();
    expect(await verifyPreviewGrant(SECRET, `${forged}.${sig}`)).toBeNull();
    expect(await verifyPreviewGrant(SECRET, `${body}.${sig}x`)).toBeNull();
    expect(await verifyPreviewGrant(SECRET, `${token}.extra`)).toBeNull();
    expect(await verifyPreviewGrant("y".repeat(40), token)).toBeNull();
    expect(await verifyPreviewGrant(SECRET, "garbage")).toBeNull();
  });

  it("does not accept a token signed for another purpose", async () => {
    const passwordToken = await signPasswordGrant(SECRET, { slug: "trip", version: 1 }, later);
    expect(await verifyPasswordGrant(SECRET, passwordToken)).toEqual({ slug: "trip", version: 1 });
    expect(await verifyPreviewGrant(SECRET, passwordToken)).toBeNull();
  });
});
