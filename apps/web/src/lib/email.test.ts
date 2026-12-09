import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { parseSender } = await import("./email");

describe("parseSender", () => {
  it.each([
    [
      "quick-page <no-reply@levrapage.com>",
      { name: "quick-page", email: "no-reply@levrapage.com" },
    ],
    ["no-reply@levrapage.com", { email: "no-reply@levrapage.com" }],
    ["<no-reply@levrapage.com>", { email: "no-reply@levrapage.com" }],
  ])("%s", (from, expected) => {
    expect(parseSender(from)).toEqual(expected);
  });
});
