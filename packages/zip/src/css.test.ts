import { describe, expect, it } from "vitest";
import { sanitizeInlineStyle, sanitizeStylesheet } from "./css";
import type { SanitizerRule } from "./report";

const ctx = { file: "css/site.css", slug: "trip" };

function run(css: string, inline = false) {
  const issues: [SanitizerRule, string][] = [];
  const fn = inline ? sanitizeInlineStyle : sanitizeStylesheet;
  const out = fn(css, ctx, (rule, detail) => issues.push([rule, detail]));
  return { out, rules: issues.map(([rule]) => rule) };
}

describe("sanitizeStylesheet", () => {
  it("returns CSS without URLs untouched", () => {
    const css = "body {\n  color: red;\n}\n";
    expect(run(css).out).toBe(css);
  });

  it("keeps relative URLs and data URLs", () => {
    const { out, rules } = run(
      "a{background:url(../img/a.png)}b{background:url(data:image/png;base64,AA)}",
    );
    expect(out).toContain("url(../img/a.png)");
    expect(out).toContain("data:image/png");
    expect(rules).toEqual([]);
  });

  it("rewrites root-absolute URLs under the slug", () => {
    const { out, rules } = run("a{background:url('/img/a.png')}");
    expect(out).toContain("/trip/img/a.png");
    expect(rules).toEqual(["path-rewritten"]);
  });

  it("removes declarations that load external resources", () => {
    const { out, rules } = run("a{color:red;background:url(https://x.com/a.png)}");
    expect(out).toBe("a{color:red}");
    expect(rules).toEqual(["external-resource-removed"]);
  });

  it("removes external @font-face sources", () => {
    const { out } = run("@font-face{font-family:X;src:url(https://fonts.gstatic.com/x.woff2)}");
    expect(out).not.toContain("gstatic");
  });

  it("removes external @import but keeps local ones", () => {
    const { out, rules } = run(
      "@import url(https://fonts.googleapis.com/css?family=Inter);@import 'local.css';@import '/abs.css';a{b:c}",
    );
    expect(out).not.toContain("googleapis");
    expect(out).toContain("local.css");
    expect(out).toContain("/trip/abs.css");
    expect(rules).toContain("css-removed");
  });

  it("removes scripting constructs", () => {
    for (const css of [
      "a{width:expression(alert(1))}",
      "a{behavior:url(x.htc)}",
      "a{-moz-binding:url(x.xml#y)}",
      "a{background:url(javascript:alert(1))}",
      "a{--bg:url(https://x.com/a.png)}",
    ]) {
      const { out } = run(css);
      expect(out, css).toBe("a{}");
    }
  });
});

describe("sanitizeInlineStyle", () => {
  it("sanitizes declaration lists", () => {
    const { out } = run("color: red; background: url(//evil.com/a.png)", true);
    expect(out).toBe("color:red");
  });
});
