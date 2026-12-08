import { describe, expect, it } from "vitest";
import { embedUrl, sanitizeHtml } from "./html";
import type { SanitizerRule } from "./report";

const ctx = { file: "index.html", slug: "trip" };

function run(html: string) {
  const issues: [SanitizerRule, string][] = [];
  const out = sanitizeHtml(html, ctx, (rule, detail) => issues.push([rule, detail]));
  return { out, rules: issues.map(([rule]) => rule) };
}

/** Only the <body> contents, for compact assertions. */
function body(html: string) {
  const { out, rules } = run(html);
  return { out: /<body>([\s\S]*)<\/body>/.exec(out)?.[1] ?? out, rules };
}

describe("sanitizeHtml", () => {
  it("keeps ordinary content intact", () => {
    const html =
      '<p class="lead">Hello <a href="about.html">about</a> <img src="img/a.png" alt="A"></p>';
    expect(body(html)).toEqual({ out: html, rules: [] });
  });

  it("removes scripts, inline and external", () => {
    const { out, rules } = body('<p>x</p><script>alert(1)</script><script src="app.js"></script>');
    expect(out).toBe("<p>x</p>");
    expect(rules).toEqual(["script-removed", "script-removed"]);
  });

  it("removes event handlers in any case", () => {
    const { out, rules } = body('<img src="a.png" onerror="alert(1)" ONLOAD="x()">');
    expect(out).toBe('<img src="a.png">');
    expect(rules).toEqual(["event-handler-removed", "event-handler-removed"]);
  });

  it("removes javascript: and data: links but keeps normal ones", () => {
    const { out } = body(
      '<a href="javascript:alert(1)">a</a><a href="data:text/html,x">b</a>' +
        '<a href="https://ok.com">c</a><a href="mailto:x@y.z">d</a>',
    );
    expect(out).toBe('<a>a</a><a>b</a><a href="https://ok.com">c</a><a href="mailto:x@y.z">d</a>');
  });

  it("removes external images and srcset candidates", () => {
    const { out, rules } = body(
      '<img src="https://cdn.com/a.png"><img src="a.png" srcset="b.png 2x, https://cdn.com/c.png 3x">',
    );
    expect(out).toBe('<img src="a.png" srcset="b.png 2x">');
    expect(rules).toEqual(["external-resource-removed", "external-resource-removed"]);
  });

  it("keeps data: images", () => {
    expect(body('<img src="data:image/png;base64,AA">').out).toBe(
      '<img src="data:image/png;base64,AA">',
    );
  });

  it("rewrites root-absolute paths under the slug", () => {
    const { out } = body(
      '<a href="/about.html">x</a><img src="/img/a.png" srcset="/img/b.png 2x">',
    );
    expect(out).toBe(
      '<a href="/trip/about.html">x</a><img src="/trip/img/a.png" srcset="/trip/img/b.png 2x">',
    );
  });

  it("removes external stylesheets (e.g. Google Fonts) and keeps local ones without integrity", () => {
    const { out, rules } = run(
      '<head><link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Inter">' +
        '<link rel="stylesheet" href="/css/site.css" integrity="sha384-x">' +
        '<link rel="preload" href="a.js" as="script"><link rel="icon" href="favicon.ico"></head>',
    );
    expect(out).not.toContain("googleapis");
    expect(out).toContain('<link rel="stylesheet" href="/trip/css/site.css">');
    expect(out).not.toContain("preload");
    expect(out).toContain('<link rel="icon" href="favicon.ico">');
    expect(rules).toContain("external-resource-removed");
  });

  it("removes <base>, meta refresh and other http-equiv tags", () => {
    const { out } = run(
      '<head><base href="https://evil.com/"><meta http-equiv="refresh" content="0;url=https://evil.com">' +
        '<meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>',
    );
    expect(out).not.toContain("evil.com");
    expect(out).toContain('<meta charset="utf-8">');
    expect(out).toContain('<meta name="viewport"');
  });

  it("unwraps forms and buttons and removes inputs", () => {
    const { out, rules } = body(
      '<form action="https://evil.com/steal"><label>Password</label><input type="password"><button>Log in</button></form>',
    );
    expect(out).toBe("<label>Password</label>Log in");
    expect(rules).toEqual(["element-removed", "element-unwrapped", "element-unwrapped"]);
  });

  it("removes objects, embeds, templates and noscript", () => {
    const { out } = body(
      '<object data="x.swf"></object><embed src="x.swf"><template><script>1</script></template><noscript><p>n</p></noscript><p>ok</p>',
    );
    expect(out).toBe("<p>ok</p>");
  });

  it("unwraps unknown and custom elements but keeps their content", () => {
    expect(body("<my-widget><p>hi</p></my-widget>").out).toBe("<p>hi</p>");
  });

  it("allows YouTube and Google Maps iframes and switches YouTube to nocookie", () => {
    const { out } = body(
      '<iframe src="https://www.youtube.com/embed/abc?start=5" onload="x()" srcdoc="<b>"></iframe>' +
        '<iframe src="https://www.google.com/maps/embed?pb=1"></iframe>',
    );
    expect(out).toContain('src="https://www.youtube-nocookie.com/embed/abc?start=5"');
    expect(out).toContain('referrerpolicy="strict-origin-when-cross-origin"');
    expect(out).toContain('src="https://www.google.com/maps/embed?pb=1"');
    expect(out).not.toContain("onload");
    expect(out).not.toContain("srcdoc");
  });

  it("removes all other iframes", () => {
    const { out, rules } = body(
      '<iframe src="https://evil.com"></iframe><iframe srcdoc="<script>1</script>"></iframe>',
    );
    expect(out).toBe("");
    expect(rules).toEqual(["iframe-removed", "iframe-removed"]);
  });

  it("sanitizes <style> elements and style attributes", () => {
    const { out } = run(
      '<style>body{background:url(https://x.com/a.png);color:red}</style><p style="background:url(//x.com/a)">x</p>',
    );
    expect(out).not.toContain("x.com");
    expect(out).toContain("color:red");
    expect(out).toContain("<p>x</p>");
  });

  it("sanitizes inline SVG", () => {
    const { out } = body(
      '<svg onload="alert(1)"><script>alert(1)</script><a xlink:href="javascript:alert(1)"><text>t</text></a>' +
        '<animate attributeName="href" values="javascript:alert(1)"/><foreignObject><p>x</p></foreignObject>' +
        '<use href="#icon"/><image href="https://evil.com/x.png"/><path d="M0 0"/></svg>',
    );
    expect(out).not.toMatch(/alert|evil|onload|animate|foreignObject/);
    expect(out).toContain('<use href="#icon"></use>');
    expect(out).toContain('<path d="M0 0"></path>');
  });

  it("removes MathML", () => {
    expect(body("<math><mi>x</mi></math><p>y</p>").out).toBe("<p>y</p>");
  });

  it("handles elements that break out of SVG", () => {
    const { out } = body('<svg><style><img src="x" onerror="alert(1)"></style></svg>');
    expect(out).not.toContain("onerror");
  });
});

describe("embedUrl", () => {
  it.each([
    ["https://www.youtube.com/embed/abc", "https://www.youtube-nocookie.com/embed/abc"],
    ["//www.youtube-nocookie.com/embed/abc", "https://www.youtube-nocookie.com/embed/abc"],
    ["https://youtube.com/embed/abc", "https://www.youtube-nocookie.com/embed/abc"],
    ["https://www.google.com/maps/embed?pb=1", "https://www.google.com/maps/embed?pb=1"],
  ])("allows %s", (src, expected) => {
    expect(embedUrl(src)).toBe(expected);
  });

  it.each([
    "http://www.youtube.com/embed/abc",
    "https://www.youtube.com/watch?v=abc",
    "https://www.youtube.com.evil.com/embed/abc",
    "https://evil.com/?https://www.youtube.com/embed/",
    "https://user@www.youtube.com/embed/abc",
    "https://www.google.com/search?q=x",
    "javascript:alert(1)",
    "embed/abc",
  ])("rejects %s", (src) => {
    expect(embedUrl(src)).toBeNull();
  });
});
