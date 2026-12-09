import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("./env", () => ({
  env: () => ({ ADMIN_EMAILS: " Boss@Example.com , second@example.com,," }),
}));

const { isListedAdmin, isPlatformAdmin, parseAdminEmails } = await import("./admins");

describe("parseAdminEmails", () => {
  it("normalizes case and whitespace and drops blanks", () => {
    expect([...parseAdminEmails(" A@x.com, b@X.com ,,")]).toEqual(["a@x.com", "b@x.com"]);
    expect(parseAdminEmails(undefined).size).toBe(0);
  });
});

describe("isPlatformAdmin", () => {
  const base = { email: "someone@example.com", emailVerified: true, isAdmin: false };

  it("grants admin to listed, confirmed emails (case-insensitive)", () => {
    expect(isPlatformAdmin({ ...base, email: "boss@EXAMPLE.com" })).toBe(true);
    expect(isListedAdmin({ email: "second@example.com", emailVerified: true })).toBe(true);
  });

  it("never grants admin to a listed email that isn't confirmed", () => {
    expect(isPlatformAdmin({ ...base, email: "boss@example.com", emailVerified: false })).toBe(
      false,
    );
  });

  it("grants admin to promoted accounts and nobody else", () => {
    expect(isPlatformAdmin({ ...base, isAdmin: true })).toBe(true);
    expect(isPlatformAdmin(base)).toBe(false);
  });
});
