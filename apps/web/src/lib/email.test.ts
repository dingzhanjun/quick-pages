import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { parseSender } = await import("./email");

describe("parseSender", () => {
  it.each([
    ["quick-page <no-reply@levrallc.com>", { name: "quick-page", email: "no-reply@levrallc.com" }],
    ["no-reply@levrallc.com", { email: "no-reply@levrallc.com" }],
    ["<no-reply@levrallc.com>", { email: "no-reply@levrallc.com" }],
  ])("%s", (from, expected) => {
    expect(parseSender(from)).toEqual(expected);
  });
});
