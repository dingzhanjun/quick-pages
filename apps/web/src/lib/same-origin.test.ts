import { describe, expect, it } from "vitest";
import { isAllowedRequestOrigin } from "./same-origin";

const APP = "https://app.levrapage.com";

function request(method: string, headers: Record<string, string> = {}) {
  return new Request(`${APP}/api/pages`, { method, headers });
}

describe("isAllowedRequestOrigin", () => {
  it("allows safe methods from anywhere", () => {
    expect(isAllowedRequestOrigin(request("GET", { origin: "https://evil.com" }), APP)).toBe(true);
  });

  it("allows mutations from the app origin", () => {
    expect(isAllowedRequestOrigin(request("POST", { origin: APP }), APP)).toBe(true);
  });

  it.each([
    "https://go.levrapage.com",
    "https://levrapage.com",
    "https://evil.com",
    "http://app.levrapage.com",
    "https://app.levrapage.com.evil.com",
    "null",
  ])("rejects mutations from %s", (origin) => {
    expect(isAllowedRequestOrigin(request("DELETE", { origin }), APP)).toBe(false);
  });

  it("falls back to Sec-Fetch-Site when Origin is missing", () => {
    expect(isAllowedRequestOrigin(request("POST", { "sec-fetch-site": "same-origin" }), APP)).toBe(
      true,
    );
    expect(isAllowedRequestOrigin(request("POST", { "sec-fetch-site": "same-site" }), APP)).toBe(
      false,
    );
    expect(isAllowedRequestOrigin(request("POST"), APP)).toBe(false);
  });
});
