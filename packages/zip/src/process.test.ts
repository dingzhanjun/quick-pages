import { describe, expect, it } from "vitest";
import { ZipError, type ZipErrorCode } from "./errors";
import { DEFAULT_ZIP_LIMITS } from "./limits";
import { isZip, processHtml, processZip } from "./process";
import { buildZip, type FixtureEntry } from "./testing/build-zip";

const INDEX = { name: "index.html", data: "<!doctype html><title>Trip</title><p>Hello</p>" };

function process(entries: FixtureEntry[], limits = DEFAULT_ZIP_LIMITS) {
  return processZip(buildZip(entries), { slug: "trip", limits });
}

async function expectZipError(promise: Promise<unknown>, code: ZipErrorCode) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ZipError);
  expect((err as ZipError).code).toBe(code);
}

function text(site: Awaited<ReturnType<typeof processZip>>, path: string): string {
  const file = site.files.find((f) => f.path === path);
  if (!file) throw new Error(`missing ${path}`);
  return new TextDecoder().decode(file.body);
}

describe("processZip", () => {
  it.each(["Index.html", "INDEX.HTM", "my-site/index.HTML"])(
    "publishes the only HTML file %s as index.html",
    async (name) => {
      const site = await process([
        { name, data: INDEX.data },
        { name: name.includes("/") ? "my-site/style.css" : "style.css", data: "p{color:red}" },
      ]);
      expect(site.files.map((f) => f.path).sort()).toEqual(["index.html", "style.css"]);
      expect(site.report.renamedEntryPage).toBe(name.replace("my-site/", ""));
    },
  );

  it("publishes an extensionless index file as index.html when it contains HTML", async () => {
    const site = await process([{ name: "index", data: INDEX.data }]);
    expect(site.files.map((f) => f.path)).toEqual(["index.html"]);
    expect(text(site, "index.html")).toContain("<title>Trip</title>");
    expect(site.report.renamedEntryPage).toBe("index");
  });

  it("still rejects an extensionless index file that isn't HTML", async () => {
    await expectZipError(process([{ name: "index", data: "just some notes" }]), "NO_INDEX_HTML");
  });

  it("publishes the only HTML file as index.html whatever it's called", async () => {
    const site = await process([
      { name: "my-site/trip.html", data: INDEX.data },
      { name: "my-site/img/a.png", data: "png" },
    ]);
    expect(site.files.map((f) => f.path).sort()).toEqual(["img/a.png", "index.html"]);
    expect(site.report.renamedEntryPage).toBe("trip.html");
  });

  it("still rejects a single HTML file that sits in a subfolder", async () => {
    await expectZipError(
      process([
        { name: "pages/trip.html", data: INDEX.data },
        { name: "style.css", data: "p{}" },
      ]),
      "NO_INDEX_HTML",
    );
  });

  it("still rejects several HTML files without an index page", async () => {
    await expectZipError(
      process([
        { name: "Index.html", data: INDEX.data },
        { name: "about.html", data: INDEX.data },
      ]),
      "NO_INDEX_HTML",
    );
  });

  it("keeps a proper index.html and leaves other index-like names alone", async () => {
    const site = await process([INDEX, { name: "Index.htm", data: INDEX.data }]);
    expect(site.files.map((f) => f.path).sort()).toEqual(["Index.htm", "index.html"]);
    expect(site.report.renamedEntryPage).toBeUndefined();
  });

  it("publishes a simple site with content types", async () => {
    const site = await process([
      INDEX,
      { name: "css/", data: "" },
      { name: "css/site.css", data: "body{color:red}" },
      { name: "img/logo.png", data: new Uint8Array([137, 80, 78, 71]), deflate: false },
    ]);
    expect(site.files.map((f) => [f.path, f.contentType])).toEqual([
      ["index.html", "text/html; charset=utf-8"],
      ["css/site.css", "text/css; charset=utf-8"],
      ["img/logo.png", "image/png"],
    ]);
    expect(text(site, "css/site.css")).toBe("body{color:red}");
    expect(site.totalSize).toBe(site.files.reduce((n, f) => n + f.body.byteLength, 0));
    expect(site.report).toMatchObject({ strippedRootFolder: null, removedFiles: [], issues: [] });
  });

  it("uses a single top-level folder as the site root", async () => {
    const site = await process([
      { name: "my-site/", data: "" },
      { name: "my-site/index.html", data: INDEX.data },
      { name: "my-site/about.html", data: "<p>About</p>" },
    ]);
    expect(site.files.map((f) => f.path)).toEqual(["index.html", "about.html"]);
    expect(site.report.strippedRootFolder).toBe("my-site");
  });

  it("ignores macOS junk and hidden files such as .env", async () => {
    const site = await process([
      { name: "my-site/index.html", data: INDEX.data },
      { name: "__MACOSX/my-site/._index.html", data: "junk" },
      { name: "my-site/.DS_Store", data: "junk" },
      { name: "my-site/.env", data: "SECRET=1" },
      { name: "my-site/.git/config", data: "x" },
    ]);
    expect(site.files.map((f) => f.path)).toEqual(["index.html"]);
    expect(site.report.removedFiles).toEqual([]);
  });

  it("removes JavaScript and other disallowed files and reports them", async () => {
    const site = await process([
      INDEX,
      { name: "app.js", data: "alert(1)" },
      { name: "server.php", data: "<?php" },
      { name: "LICENSE", data: "MIT" },
    ]);
    expect(site.files.map((f) => f.path)).toEqual(["index.html"]);
    expect(site.report.removedFiles.map((f) => f.path)).toEqual([
      "app.js",
      "server.php",
      "LICENSE",
    ]);
    expect(site.report.removedFiles[0]?.reason).toMatch(/JavaScript/);
  });

  it("sanitizes HTML and CSS and records what changed", async () => {
    const site = await process([
      {
        name: "index.html",
        data: '<link rel="stylesheet" href="/css/site.css"><p onclick="x()">Hi</p><script src="app.js"></script>',
      },
      { name: "css/site.css", data: "body{background:url(/img/bg.png)}" },
    ]);
    expect(text(site, "index.html")).not.toMatch(/script|onclick/);
    expect(text(site, "index.html")).toContain('href="/trip/css/site.css"');
    expect(text(site, "css/site.css")).toContain("url(/trip/img/bg.png)");
    expect(site.report.issueCounts).toEqual({
      "path-rewritten": 2,
      "event-handler-removed": 1,
      "script-removed": 1,
    });
  });

  it("removes unsafe SVG files and keeps safe ones", async () => {
    const site = await process([
      INDEX,
      { name: "ok.svg", data: '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>' },
      { name: "bad.svg", data: '<svg onload="alert(1)"></svg>' },
    ]);
    expect(site.files.map((f) => f.path)).toEqual(["index.html", "ok.svg"]);
    expect(site.report.removedFiles).toEqual([
      { path: "bad.svg", reason: expect.stringMatching(/event handler/) },
    ]);
  });

  it("requires index.html at the site root when there are several pages", async () => {
    await expectZipError(
      process([
        { name: "a/index.html", data: "x" },
        { name: "b.html", data: "x" },
      ]),
      "NO_INDEX_HTML",
    );
  });

  it("rejects files that are not ZIPs", async () => {
    await expectZipError(
      processZip(new TextEncoder().encode("hello"), { slug: "trip" }),
      "NOT_A_ZIP",
    );
  });

  it.each([
    ["../evil.html"],
    ["a/../../evil.html"],
    ["/etc/passwd"],
    ["C:/evil.html"],
    ["a\\..\\evil.html"],
    ["a//b.html"],
    ["a/./b.html"],
    ["a\u0000.html"],
  ])("rejects the unsafe path %j", async (name) => {
    await expectZipError(process([INDEX, { name, data: "x" }]), "UNSAFE_PATH");
  });

  it("rejects symlinks", async () => {
    await expectZipError(
      process([INDEX, { name: "link.html", data: "/etc/passwd", mode: 0o120777 }]),
      "SYMLINK",
    );
  });

  it("rejects encrypted entries", async () => {
    await expectZipError(
      process([INDEX, { name: "a.html", data: "x", encrypted: true }]),
      "ENCRYPTED",
    );
  });

  it("rejects duplicate paths", async () => {
    await expectZipError(process([INDEX, { name: "index.html", data: "again" }]), "DUPLICATE_PATH");
  });

  it("enforces the compressed size limit", async () => {
    const limits = { ...DEFAULT_ZIP_LIMITS, maxCompressedBytes: 100 };
    await expectZipError(
      process([INDEX, { name: "a.txt", data: "x".repeat(200), deflate: false }], limits),
      "ZIP_TOO_LARGE",
    );
  });

  it("enforces the file count limit", async () => {
    const limits = { ...DEFAULT_ZIP_LIMITS, maxFileCount: 2 };
    const files = [INDEX, { name: "a.txt", data: "a" }, { name: "b.txt", data: "b" }];
    await expectZipError(process(files, limits), "TOO_MANY_FILES");
  });

  it("enforces the expanded size limit using declared sizes, before extracting", async () => {
    await expectZipError(
      process([INDEX, { name: "big.txt", data: "x", declaredSize: 2 ** 31 }]),
      "EXPANDED_TOO_LARGE",
    );
  });

  it("rejects ZIP bombs by compression ratio", async () => {
    await expectZipError(
      process([INDEX, { name: "zeros.txt", data: new Uint8Array(5 * 1024 * 1024) }]),
      "COMPRESSION_RATIO",
    );
  });

  it("does not flag small, highly compressible files", async () => {
    const site = await process([INDEX, { name: "spaces.txt", data: " ".repeat(100_000) }]);
    expect(site.files).toHaveLength(2);
  });

  it("fails when an entry's real size doesn't match its declared size", async () => {
    await expectZipError(
      process([INDEX, { name: "lie.txt", data: "x".repeat(1000), declaredSize: 10 }]),
      "NOT_A_ZIP",
    );
  });
});

describe("processHtml", () => {
  const html = (s: string) => new TextEncoder().encode(s);

  it("publishes a single file as a sanitized index.html", () => {
    const site = processHtml(
      html(
        '<!doctype html><title>Trip</title><h1 onclick="x()">Hi</h1><img src="/a.png"><script>1</script>',
      ),
      { slug: "trip" },
    );
    expect(site.files.map((f) => [f.path, f.contentType])).toEqual([
      ["index.html", "text/html; charset=utf-8"],
    ]);
    const out = new TextDecoder().decode(site.files[0]!.body);
    expect(out).not.toMatch(/script|onclick/);
    expect(out).toContain('src="/trip/a.png"');
    expect(site.report.issueCounts).toMatchObject({
      "script-removed": 1,
      "event-handler-removed": 1,
    });
    expect(site.totalSize).toBe(site.files[0]!.body.byteLength);
  });

  it("keeps embedded data: images", () => {
    const site = processHtml(html('<img src="data:image/png;base64,AA">'), { slug: "trip" });
    expect(new TextDecoder().decode(site.files[0]!.body)).toContain("data:image/png;base64,AA");
  });

  it("rejects binary and empty files", () => {
    expect(() =>
      processHtml(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]), { slug: "trip" }),
    ).toThrow(ZipError);
    expect(() => processHtml(new Uint8Array(), { slug: "trip" })).toThrow(/not an HTML page/);
  });

  it("enforces the size limit", () => {
    const limits = { ...DEFAULT_ZIP_LIMITS, maxExpandedBytes: 10 };
    expect(() => processHtml(html("<p>more than ten bytes</p>"), { slug: "trip", limits })).toThrow(
      /too large/,
    );
  });
});

describe("isZip", () => {
  it("recognizes ZIP signatures only", () => {
    expect(isZip(buildZip([INDEX]))).toBe(true);
    expect(isZip(new Uint8Array([0x50, 0x4b, 0x05, 0x06]))).toBe(true);
    expect(isZip(new TextEncoder().encode("<!doctype html>"))).toBe(false);
    expect(isZip(new Uint8Array([0x50, 0x4b, 0x03]))).toBe(false);
  });
});

describe("processZip with several pages and stylesheets", () => {
  it("accepts index.htm as the entry page", async () => {
    const site = await process([{ name: "index.htm", data: "<h1>Home</h1>" }]);
    expect(site.files.map((f) => f.path)).toEqual(["index.htm"]);
  });

  it("accepts index.htm inside a single top-level folder", async () => {
    const site = await process([
      { name: "trip/index.htm", data: "<h1>Home</h1>" },
      { name: "trip/about.htm", data: "<h1>About</h1>" },
    ]);
    expect(site.report.strippedRootFolder).toBe("trip");
    expect(site.files.map((f) => f.path)).toEqual(["index.htm", "about.htm"]);
  });

  it("keeps several pages with stylesheets beside them and in sub-folders", async () => {
    const site = await process([
      {
        name: "index.html",
        data: '<link rel="stylesheet" href="style.css"><a href="guide/day1.html">Day 1</a>',
      },
      { name: "style.css", data: "body{color:navy}" },
      {
        name: "guide/day1.html",
        data: '<link rel="stylesheet" href="../style.css"><link rel="stylesheet" href="css/day.css">',
      },
      { name: "guide/css/day.css", data: "h1{color:teal;background:url(../img/bg.png)}" },
      { name: "guide/img/bg.png", data: new Uint8Array([137, 80, 78, 71]), deflate: false },
    ]);
    expect(site.files.map((f) => f.path)).toEqual([
      "index.html",
      "style.css",
      "guide/day1.html",
      "guide/css/day.css",
      "guide/img/bg.png",
    ]);
    const day1 = text(site, "guide/day1.html");
    expect(day1).toContain('href="../style.css"');
    expect(day1).toContain('href="css/day.css"');
    expect(text(site, "guide/css/day.css")).toBe("h1{color:teal;background:url(../img/bg.png)}");
    expect(site.report.issues).toEqual([]);
  });

  it("still requires an entry page when there are several pages", async () => {
    await expectZipError(
      process([
        { name: "home.html", data: "x" },
        { name: "about.html", data: "x" },
      ]),
      "NO_INDEX_HTML",
    );
  });

  it("uses a lone page as the entry page whatever it's called", async () => {
    const site = await process([{ name: "home.html", data: INDEX.data }]);
    expect(site.files.map((f) => f.path)).toEqual(["index.html"]);
  });
});

describe("Open Graph on entry pages", () => {
  const pageUrl = "https://go.levrapage.com/trip/";

  it("adds the owner's link-preview description for single HTML uploads and ZIPs", async () => {
    const options = { slug: "trip", pageUrl, ogDescription: "Ten days in Japan." };
    const html = processHtml(new TextEncoder().encode(INDEX.data), options);
    expect(text(html, "index.html")).toContain('og:description" content="Ten days in Japan."');
    const zip = await processZip(buildZip([INDEX]), options);
    expect(text(zip, "index.html")).toContain('og:description" content="Ten days in Japan."');
    expect(text(zip, "index.html")).toContain('og:title" content="Trip"');
  });

  it("tags the root index page only", async () => {
    const site = await processZip(
      buildZip([
        { name: "index.htm", data: '<title>Home</title><img src="/img/cover.jpg">' },
        { name: "about.html", data: "<title>About</title>" },
        { name: "guide/index.html", data: "<title>Guide</title>" },
      ]),
      { slug: "trip", pageUrl },
    );
    expect(text(site, "index.htm")).toContain(
      'og:image" content="https://go.levrapage.com/trip/img/cover.jpg"',
    );
    expect(text(site, "about.html")).not.toContain("og:");
    expect(text(site, "guide/index.html")).not.toContain("og:");
  });

  it("tags a single uploaded HTML file", () => {
    const site = processHtml(new TextEncoder().encode("<title>Solo</title>"), {
      slug: "trip",
      pageUrl,
    });
    expect(new TextDecoder().decode(site.files[0]!.body)).toContain('og:title" content="Solo"');
  });

  it("publishes an embedded preview image as a file of the site", async () => {
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const zipSite = await processZip(
      buildZip([
        { name: "index.html", data: `<title>Z</title><img src="data:image/png;base64,${png}">` },
      ]),
      { slug: "trip", pageUrl },
    );
    const htmlSite = processHtml(
      new TextEncoder().encode(`<img src="data:image/png;base64,${png}">`),
      {
        slug: "trip",
        pageUrl,
      },
    );
    for (const site of [zipSite, htmlSite]) {
      const image = site.files.find((f) => f.path.startsWith("og-image-"));
      expect(image?.contentType).toBe("image/png");
      expect(text(site, "index.html")).toContain(`og:image" content="${pageUrl}${image!.path}"`);
      expect(site.totalSize).toBe(site.files.reduce((n, f) => n + f.body.byteLength, 0));
    }
  });

  it("adds nothing without a pageUrl", async () => {
    const site = await process([INDEX]);
    expect(text(site, "index.html")).not.toContain("og:");
  });
});
