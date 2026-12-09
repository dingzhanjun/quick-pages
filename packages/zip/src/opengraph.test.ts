import { parse, serialize } from "parse5";
import { describe, expect, it } from "vitest";
import { addOpenGraph } from "./opengraph";

const PAGE = "https://pages.levrallc.com/trip/";

function og(html: string): string {
  const doc = parse(html);
  addOpenGraph(doc, PAGE);
  return serialize(doc);
}

describe("addOpenGraph", () => {
  it("uses <title> and the first image, as absolute URLs", () => {
    const out = og(
      '<title> Two weeks in Japan </title><img src="img/fuji.jpg"><img src="img/second.jpg">',
    );
    expect(out).toContain('<meta property="og:title" content="Two weeks in Japan">');
    expect(out).toContain(
      '<meta property="og:image" content="https://pages.levrallc.com/trip/img/fuji.jpg">',
    );
    expect(out).toContain('<meta property="og:url" content="https://pages.levrallc.com/trip/">');
    expect(out).toContain('<meta property="og:type" content="website">');
    expect(out).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(out).not.toMatch(/og:image" content="[^"]*second/);
  });

  it("resolves root-absolute (already slug-rewritten) image paths", () => {
    expect(og('<img src="/trip/img/a.png">')).toContain(
      'content="https://pages.levrallc.com/trip/img/a.png"',
    );
  });

  it("skips data: images and uses the next real image", () => {
    const out = og('<img src="data:image/png;base64,AA"><img src="cover.png">');
    expect(out).toContain('og:image" content="https://pages.levrallc.com/trip/cover.png"');
  });

  it("falls back to the first <h1> for the title", () => {
    expect(og("<h1>Kyoto <em>guide</em></h1>")).toContain('og:title" content="Kyoto guide"');
  });

  it("uses a summary card and no og:image when there is no usable image", () => {
    const out = og('<title>Text only</title><img src="data:image/png;base64,AA">');
    expect(out).not.toContain("og:image");
    expect(out).toContain('twitter:card" content="summary"');
  });

  it("keeps tags the owner already set", () => {
    const out = og(
      '<head><meta property="og:title" content="Mine"><meta property="og:image" content="https://x/y.png"></head><title>Other</title><img src="a.png">',
    );
    expect(out.match(/og:title/g)).toHaveLength(1);
    expect(out.match(/og:image/g)).toHaveLength(1);
    expect(out).toContain('content="Mine"');
  });

  it("escapes titles safely", () => {
    expect(og('<title>A "quoted" & <b>bold</b></title>')).toContain(
      'og:title" content="A &quot;quoted&quot; &amp; &lt;b&gt;bold&lt;/b&gt;"',
    );
  });
});
