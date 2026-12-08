import { describe, expect, it } from "vitest";
import { DESCRIPTION_MAX_LENGTH, pageDescriptionSchema } from "./page-input";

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
