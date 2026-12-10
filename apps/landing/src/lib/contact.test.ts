import { describe, expect, it } from "vitest";
import { allowContactAttempt, contactRecipient, validateContact } from "./contact";

const VALID = { name: "Ana", email: "ana@example.com", message: "Hello, I have a question." };

describe("validateContact", () => {
  it("accepts a normal message", () => {
    expect(validateContact(VALID)).toEqual({});
  });

  it("flags each bad field", () => {
    const errors = validateContact({ name: "", email: "not-an-email", message: "hi" });
    expect(Object.keys(errors).sort()).toEqual(["email", "message", "name"]);
  });

  it("rejects addresses that could smuggle extra recipients", () => {
    expect(validateContact({ ...VALID, email: "a@b.com, c@d.com" }).email).toBeDefined();
    expect(validateContact({ ...VALID, email: "Ana <a@b.com>" }).email).toBeDefined();
  });

  it("keeps the name on one line (it goes into the email subject)", () => {
    expect(validateContact({ ...VALID, name: "Ana\nBcc: x@y.com" }).name).toBeDefined();
  });

  it("caps the message length", () => {
    expect(validateContact({ ...VALID, message: "x".repeat(5001) }).message).toBeDefined();
  });
});

describe("allowContactAttempt", () => {
  it("allows five messages an hour per visitor", () => {
    const now = 1_000_000;
    const results = Array.from({ length: 6 }, () => allowContactAttempt("1.2.3.4", now));
    expect(results).toEqual([true, true, true, true, true, false]);
    expect(allowContactAttempt("5.6.7.8", now)).toBe(true);
    expect(allowContactAttempt("1.2.3.4", now + 60 * 60 * 1000)).toBe(true);
  });
});

describe("contactRecipient", () => {
  it("prefers CONTACT_EMAIL, then the first admin", () => {
    process.env.CONTACT_EMAIL = "";
    process.env.ADMIN_EMAILS = " first@example.com , second@example.com";
    expect(contactRecipient()).toBe("first@example.com");
    process.env.CONTACT_EMAIL = "hello@example.com";
    expect(contactRecipient()).toBe("hello@example.com");
  });
});
