import { describe, expect, it } from "vitest";
import { CONTENT_SECURITY_POLICY, withSecurityHeaders } from "./headers";

describe("CONTENT_SECURITY_POLICY", () => {
  it("blocks scripts, forms and plugins", () => {
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("form-action 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
  });

  it("does not allow any external origin outside the embed allowlist", () => {
    const directives = CONTENT_SECURITY_POLICY.split("; ").filter(
      (d) => !d.startsWith("frame-src"),
    );
    expect(directives.join(" ")).not.toMatch(/https?:/);
  });
});

describe("withSecurityHeaders", () => {
  it("sets nosniff and keeps existing headers", () => {
    const headers = withSecurityHeaders(new Headers({ "Content-Type": "text/html" }));
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Content-Type")).toBe("text/html");
  });
});
