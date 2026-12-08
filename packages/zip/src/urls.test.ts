import { describe, expect, it } from "vitest";
import { classifyUrl } from "./urls";

const ctx = { file: "blog/post.html", slug: "travel-to-japan" };

describe("classifyUrl", () => {
  it.each([
    ["", "empty"],
    ["#top", "fragment"],
    ["https://example.com/a.png", "external"],
    ["HTTP://example.com", "external"],
    ["//evil.com/x.css", "external"],
    ["/\\evil.com/x.css", "external"],
    ["\\\\evil.com/x.css", "external"],
    ["mailto:a@b.com", "contact"],
    ["tel:+1555", "contact"],
    ["data:image/png;base64,AAA", "data"],
    ["javascript:alert(1)", "unsafe"],
    ["  JaVaScRiPt:alert(1)", "unsafe"],
    ["java\nscript:alert(1)", "unsafe"],
    ["\u0001javascript:alert(1)", "unsafe"],
    ["vbscript:x", "unsafe"],
    ["blob:https://x/y", "unsafe"],
    ["../../other-page/secret.png", "unsafe"],
    ["%2e%2e/%2e%2e/x.png", "unsafe"],
    ["/../other-page/x.png", "unsafe"],
    ["%zz", "unsafe"],
  ])("%j is %s", (url, type) => {
    expect(classifyUrl(url, ctx).type).toBe(type);
  });

  it("keeps relative paths that stay inside the site", () => {
    expect(classifyUrl("../css/a.css?v=2", ctx)).toEqual({
      type: "local",
      url: "../css/a.css?v=2",
      rewritten: false,
    });
  });

  it("rewrites root-absolute paths under the slug", () => {
    expect(classifyUrl("/css/a.css#x", ctx)).toEqual({
      type: "local",
      url: "/travel-to-japan/css/a.css#x",
      rewritten: true,
    });
    expect(classifyUrl("/", ctx)).toMatchObject({ url: "/travel-to-japan/" });
  });
});
