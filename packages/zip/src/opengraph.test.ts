import { parse, serialize } from "parse5";
import { describe, expect, it } from "vitest";
import { addOpenGraph, extractDataImage } from "./opengraph";

const PAGE = "https://go.levrapage.com/trip/";
// A real 1×1 PNG.
const PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function og(html: string, description?: string): string {
  const doc = parse(html);
  addOpenGraph(doc, PAGE, description);
  return serialize(doc);
}

describe("addOpenGraph", () => {
  it("uses <title> and the first image, as absolute URLs", () => {
    const out = og(
      '<title> Two weeks in Japan </title><img src="img/fuji.jpg"><img src="img/second.jpg">',
    );
    expect(out).toContain('<meta property="og:title" content="Two weeks in Japan">');
    expect(out).toContain(
      '<meta property="og:image" content="https://go.levrapage.com/trip/img/fuji.jpg">',
    );
    expect(out).toContain('<meta property="og:url" content="https://go.levrapage.com/trip/">');
    expect(out).toContain('<meta property="og:type" content="website">');
    expect(out).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(out).not.toMatch(/og:image" content="[^"]*second/);
  });

  it("resolves root-absolute (already slug-rewritten) image paths", () => {
    expect(og('<img src="/trip/img/a.png">')).toContain(
      'content="https://go.levrapage.com/trip/img/a.png"',
    );
  });

  it("extracts an embedded first image into a file and uses it", () => {
    const doc = parse(
      `<title>T</title><img src="data:image/png;base64,${PNG_B64}"><img src="b.png">`,
    );
    const extracted = addOpenGraph(doc, PAGE);
    expect(extracted?.path).toMatch(/^og-image-[0-9a-f]{12}\.png$/);
    expect(extracted?.contentType).toBe("image/png");
    expect(Buffer.from(extracted!.body).toString("base64")).toBe(PNG_B64);
    const out = serialize(doc);
    expect(out).toContain(`og:image" content="https://go.levrapage.com/trip/${extracted!.path}"`);
    expect(out).toContain(`src="data:image/png;base64,${PNG_B64}"`); // the page itself is unchanged
  });

  it("names extracted files by content, so the same image gets the same name", () => {
    const a = extractDataImage(`data:image/png;base64,${PNG_B64}`);
    const b = extractDataImage(`data:image/png;base64,${PNG_B64.slice(0, 20)}
${PNG_B64.slice(20)}`);
    expect(a?.path).toBe(b?.path);
    expect(extractDataImage("data:image/jpg;base64,/9j/4AAQ")?.path).toMatch(/\.jpg$/);
    expect(extractDataImage("data:image/jpg;base64,/9j/4AAQ")?.contentType).toBe("image/jpeg");
  });

  it.each([
    ["SVG", "data:image/svg+xml;base64,PHN2Zy8+"],
    ["not base64", "data:image/png,%89PNG"],
    ["malformed base64", "data:image/png;base64,***"],
    ["empty", "data:image/png;base64,"],
    ["too large", `data:image/png;base64,${"A".repeat(7 * 1024 * 1024)}`],
  ])("skips an unusable embedded image (%s) and uses the next one", (_label, src) => {
    const doc = parse(`<img src="${src}"><img src="cover.png">`);
    expect(addOpenGraph(doc, PAGE)).toBeNull();
    expect(serialize(doc)).toContain('og:image" content="https://go.levrapage.com/trip/cover.png"');
  });

  it("falls back to the first <h1> for the title", () => {
    expect(og("<h1>Kyoto <em>guide</em></h1>")).toContain('og:title" content="Kyoto guide"');
  });

  it("uses a summary card and no og:image when there is no usable image", () => {
    const out = og('<title>Text only</title><img src="data:image/svg+xml;base64,PHN2Zy8+">');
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

  it("adds the owner's upload-form description and keeps the page's own title", () => {
    const out = og("<head><title>Trip</title></head>", "Ten days in Japan.");
    expect(out).toContain('og:description" content="Ten days in Japan."');
    expect(out).toContain('og:title" content="Trip"');
  });

  it("adds no og:description without one from the upload form", () => {
    expect(og("<head><title>Trip</title></head>")).not.toContain("og:description");
  });

  it("replaces an og:description already in the page with the upload-form one", () => {
    const out = og(
      '<head><meta property="og:description" content="Old"><meta property="og:title" content="Mine"></head>',
      "New text",
    );
    expect(out.match(/og:description/g)).toHaveLength(1);
    expect(out).toContain('og:description" content="New text"');
    expect(out).toContain('og:title" content="Mine"');
  });

  it("escapes titles safely", () => {
    expect(og('<title>A "quoted" & <b>bold</b></title>')).toContain(
      'og:title" content="A &quot;quoted&quot; &amp; &lt;b&gt;bold&lt;/b&gt;"',
    );
  });

  it("escapes upload-form descriptions safely", () => {
    expect(og("<head></head>", 'Say "hi" <script>')).toContain(
      'og:description" content="Say &quot;hi&quot; &lt;script&gt;"',
    );
  });
});
