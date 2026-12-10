import { describe, expect, it } from "vitest";
import {
  DESCRIPTION_MAX_LENGTH,
  newPageSchema,
  ogDescriptionSchema,
  pageDescriptionSchema,
  slugSchema,
} from "./page-input";

describe("pageDescriptionSchema", () => {
  it("accepts and trims a normal description", () => {
    expect(pageDescriptionSchema.parse("  A guide to visiting Japan  ")).toBe(
      "A guide to visiting Japan",
    );
  });

  it.each([undefined, "", "   ", "too short"])("rejects missing or too-short input %j", (input) => {
    expect(pageDescriptionSchema.safeParse(input).success).toBe(false);
  });

  it("rejects descriptions over the maximum length", () => {
    const long = "a".repeat(DESCRIPTION_MAX_LENGTH + 1);
    expect(pageDescriptionSchema.safeParse(long).success).toBe(false);
  });
});

describe("slugSchema", () => {
  it.each([
    ["travel-to-japan", "travel-to-japan"],
    ["  Travel-To-Japan ", "travel-to-japan"],
    ["abc", "abc"],
    ["2026-trip", "2026-trip"],
  ])("accepts %j as %j", (input, expected) => {
    expect(slugSchema.parse(input)).toBe(expected);
  });

  it.each([
    "ab",
    "a".repeat(61),
    "-trip",
    "trip-",
    "my--trip",
    "my_trip",
    "my trip",
    "trip/x",
    "../x",
    "_preview",
    "tríp",
    "admin",
    "www",
    "login",
  ])("rejects %j", (input) => {
    expect(slugSchema.safeParse(input).success).toBe(false);
  });
});

describe("newPageSchema", () => {
  const valid = {
    slug: "travel-to-japan",
    description: "Two weeks in Japan in spring.",
    lifetime: "30d",
  };

  it("accepts a complete form", () => {
    expect(newPageSchema.safeParse(valid).success).toBe(true);
  });

  it.each(["1y", "", null])("rejects the lifetime %j", (lifetime) => {
    expect(newPageSchema.safeParse({ ...valid, lifetime }).success).toBe(false);
  });

  it("requires a description", () => {
    expect(newPageSchema.safeParse({ ...valid, description: null }).success).toBe(false);
  });
});

describe("ogDescriptionSchema", () => {
  it("turns blank or missing into null", () => {
    expect(ogDescriptionSchema.parse("   ")).toBeNull();
    expect(ogDescriptionSchema.parse(null)).toBeNull();
    expect(ogDescriptionSchema.parse(undefined)).toBeNull();
  });

  it("puts the text on one line", () => {
    expect(ogDescriptionSchema.parse("  Ten days in Japan.\n\nTemples and trains.  ")).toBe(
      "Ten days in Japan. Temples and trains.",
    );
  });

  it("rejects long descriptions", () => {
    expect(ogDescriptionSchema.safeParse("x".repeat(301)).success).toBe(false);
  });
});
