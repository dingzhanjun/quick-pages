import { hashPagePassword, signPreviewGrant, type PageEntry } from "@quick-page/page-access";
import { beforeEach, describe, expect, it } from "vitest";
import { pageControlsHtml, pageFooterHtml, serve, sitePath } from "./serve";
import { fakeKV, fakeR2 } from "./testing/fakes";

const SECRET = "k".repeat(40);
const PAGE = "11111111-1111-4111-8111-111111111111";
const LIVE = "22222222-2222-4222-8222-222222222222";
const PENDING = "33333333-3333-4333-8333-333333333333";
const ORIGIN = "https://go.levrapage.com";

let r2: ReturnType<typeof fakeR2>;
let kv: ReturnType<typeof fakeKV>;

function env() {
  return { SITES: r2.bucket, PAGES: kv.kv, PAGE_SIGNING_SECRET: SECRET };
}

function get(path: string, headers: Record<string, string> = {}, method = "GET") {
  return serve(new Request(`${ORIGIN}${path}`, { method, headers }), env());
}

async function publish(entry: Partial<PageEntry> = {}) {
  await kv.kv.put(
    "trip",
    JSON.stringify({ pageId: PAGE, deployId: LIVE, expiresAt: null, password: null, ...entry }),
  );
}

beforeEach(async () => {
  r2 = fakeR2();
  kv = fakeKV();
  const put = (deploy: string, path: string, body: string, contentType: string) =>
    r2.bucket.put(`sites/${PAGE}/${deploy}/${path}`, body, { httpMetadata: { contentType } });
  await put(LIVE, "index.html", "<h1>Live</h1>", "text/html; charset=utf-8");
  await put(LIVE, "css/site.css", "body{color:red}", "text/css; charset=utf-8");
  await put(LIVE, "about/index.html", "<h1>About</h1>", "text/html; charset=utf-8");
  await put(LIVE, "video.mp4", "0123456789", "video/mp4");
  await put(PENDING, "index.html", "<h1>Pending</h1>", "text/html; charset=utf-8");
});

describe("serve", () => {
  it("serves the live deploy with security and cache headers", async () => {
    await publish();
    const res = await get("/trip/");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<h1>Live</h1>");
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("content-security-policy")).toContain("script-src 'none'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect((await get("/trip/css/site.css")).headers.get("cache-control")).toBe(
      "public, max-age=300",
    );
  });

  it("redirects /slug to /slug/ and folders to their index", async () => {
    await publish();
    const bare = await get("/trip?x=1");
    expect([bare.status, bare.headers.get("location")]).toEqual([301, "/trip/?x=1"]);
    const folder = await get("/trip/about");
    expect([folder.status, folder.headers.get("location")]).toEqual([301, "/trip/about/"]);
    expect(await (await get("/trip/about/")).text()).toBe("<h1>About</h1>");
  });

  it("returns 404 for unknown pages, files and the root", async () => {
    await publish();
    expect((await get("/nope/")).status).toBe(404);
    expect((await get("/trip/missing.png")).status).toBe(404);
    expect((await get("/")).status).toBe(404);
    expect((await get("/Bad_Slug/")).status).toBe(404);
  });

  it("serves index.htm for folder addresses when there is no index.html", async () => {
    await kv.kv.put(
      "trip",
      JSON.stringify({ pageId: PAGE, deployId: PENDING, expiresAt: null, password: null }),
    );
    await r2.bucket.delete(`sites/${PAGE}/${PENDING}/index.html`);
    const put = (path: string, body: string) =>
      r2.bucket.put(`sites/${PAGE}/${PENDING}/${path}`, body, {
        httpMetadata: { contentType: "text/html" },
      });
    await put("index.htm", "<h1>Home htm</h1>");
    await put("guide/index.htm", "<h1>Guide htm</h1>");
    expect(await (await get("/trip/")).text()).toBe("<h1>Home htm</h1>");
    const folder = await get("/trip/guide");
    expect([folder.status, folder.headers.get("location")]).toEqual([301, "/trip/guide/"]);
    expect(await (await get("/trip/guide/")).text()).toBe("<h1>Guide htm</h1>");
  });

  it("prefers index.html when both exist", async () => {
    await publish();
    await r2.bucket.put(`sites/${PAGE}/${LIVE}/index.htm`, "<h1>htm</h1>", {
      httpMetadata: { contentType: "text/html" },
    });
    expect(await (await get("/trip/")).text()).toBe("<h1>Live</h1>");
  });

  it("uses the site's own 404.html when it has one", async () => {
    await publish();
    await r2.bucket.put(`sites/${PAGE}/${LIVE}/404.html`, "<h1>Lost?</h1>", {
      httpMetadata: { contentType: "text/html" },
    });
    const res = await get("/trip/missing.html");
    expect([res.status, await res.text()]).toEqual([404, "<h1>Lost?</h1>"]);
  });

  it("shows an expired page with 410", async () => {
    await publish({ expiresAt: Date.now() - 1000 });
    expect((await get("/trip/")).status).toBe(410);
  });

  it.each(["/trip/../x", "/trip/%2e%2e/x"])(
    "resolves dot segments like a browser: %s → /x/",
    async (path) => {
      await publish();
      const res = await get(path);
      expect([res.status, res.headers.get("location")]).toEqual([301, "/x/"]);
    },
  );

  it.each(["/trip/a%2Fb", "/trip/a%5Cb", "/trip/%00", "/trip/a/%2e%2e%2f%2e%2e%2fx"])(
    "refuses to leave the site: %s",
    async (path) => {
      await publish();
      expect((await get(path)).status).toBe(404);
    },
  );

  it("supports conditional and range requests", async () => {
    await publish();
    const first = await get("/trip/css/site.css");
    const etag = first.headers.get("etag")!;
    expect((await get("/trip/css/site.css", { "if-none-match": etag })).status).toBe(304);
    const partial = await get("/trip/video.mp4", { range: "bytes=2-5" });
    expect(partial.status).toBe(206);
    expect(partial.headers.get("content-range")).toBe("bytes 2-5/10");
    expect(await partial.text()).toBe("2345");
  });

  it("answers HEAD without a body and rejects other methods", async () => {
    await publish();
    const head = await get("/trip/", {}, "HEAD");
    expect([head.status, await head.text()]).toEqual([200, ""]);
    expect((await get("/trip/", {}, "PUT")).status).toBe(405);
  });
});

describe("password protection", () => {
  async function protect(password = "sakura", version = 1) {
    await publish({ password: { hash: await hashPagePassword(SECRET, PAGE, password), version } });
  }

  async function unlock(password: string, next = "/trip/about/") {
    const body = new URLSearchParams({ password, next });
    return serve(new Request(`${ORIGIN}/_qp/unlock/trip`, { method: "POST", body }), env());
  }

  it("asks for the password on every path, including assets", async () => {
    await protect();
    for (const path of ["/trip/", "/trip/css/site.css"]) {
      const res = await get(path);
      expect(res.status).toBe(401);
      expect(await res.text()).toContain("password protected");
      expect(res.headers.get("content-security-policy")).toContain("form-action 'self'");
    }
  });

  it("rejects a wrong password", async () => {
    await protect();
    const res = await unlock("wrong");
    expect(res.status).toBe(401);
    expect(await res.text()).toContain("not correct");
  });

  it("unlocks with the right password via a path-scoped cookie", async () => {
    await protect();
    const res = await unlock("sakura");
    expect([res.status, res.headers.get("location")]).toEqual([303, "/trip/about/"]);
    const setCookie = res.headers.get("set-cookie")!;
    expect(setCookie).toMatch(
      /^__Secure-qp-access=[^;]+; Path=\/trip\/; Max-Age=604800; HttpOnly; SameSite=Lax; Secure$/,
    );
    const cookie = setCookie.split(";")[0]!;
    const page = await get("/trip/css/site.css", { cookie });
    expect(page.status).toBe(200);
    expect(page.headers.get("cache-control")).toBe("private, no-store");
  });

  it("never redirects outside the page after unlocking", async () => {
    await protect();
    for (const next of ["https://evil.com", "//evil.com", "/other/"]) {
      expect((await unlock("sakura", next)).headers.get("location")).toBe("/trip/");
    }
  });

  it("invalidates old cookies when the password changes", async () => {
    await protect("sakura", 1);
    const cookie = (await unlock("sakura")).headers.get("set-cookie")!.split(";")[0]!;
    await protect("fuji", 2);
    expect((await get("/trip/", { cookie })).status).toBe(401);
  });
});

describe("previews", () => {
  async function previewCookie() {
    const token = await signPreviewGrant(
      SECRET,
      { slug: "trip", pageId: PAGE, deployId: PENDING },
      Date.now() + 60_000,
    );
    const res = await get(`/_qp/preview?token=${token}`);
    expect([res.status, res.headers.get("location")]).toEqual([303, "/trip/"]);
    return res.headers.get("set-cookie")!.split(";")[0]!;
  }

  it("shows the pending deploy at the real address, even before publishing", async () => {
    const cookie = await previewCookie();
    const res = await get("/trip/", { cookie });
    expect(await res.text()).toBe("<h1>Pending</h1>");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect((await get("/trip/")).status).toBe(404);
  });

  it("skips the password gate for previews", async () => {
    await publish({ password: { hash: "x", version: 1 } });
    expect((await get("/trip/", { cookie: await previewCookie() })).status).toBe(200);
  });

  it("rejects bad preview links", async () => {
    expect((await get("/_qp/preview?token=forged.token")).status).toBe(403);
  });
});

describe("sitePath", () => {
  it.each([
    ["", "index.html"],
    ["a/", "a/index.html"],
    ["css/x.css", "css/x.css"],
    ["my%20photo.jpg", "my photo.jpg"],
  ])("%j → %j", (rest, path) => {
    expect(sitePath(rest)).toBe(path);
  });

  it.each(["..", "a/../b", "a//b", "%2e%2e", "a%2fb", "%zz"])("rejects %j", (rest) => {
    expect(sitePath(rest)).toBeNull();
  });
});

describe("pageFooterHtml", () => {
  const html = pageFooterHtml("https://app.levrapage.com/", "https://levrapage.com");

  it("credits levrapage.com and links to sign-up, without the live-only controls", () => {
    expect(html).toMatch(/href="https:\/\/levrapage\.com\/"[^>]*>Powered by levrapage\.com</);
    expect(html).toMatch(/href="https:\/\/app\.levrapage\.com\/sign-up"[^>]*>Launch My Page</);
    expect(html).not.toContain("Report page");
    expect(html).not.toMatch(/<script|on[a-z]+=/i);
  });
});

describe("pageControlsHtml", () => {
  const html = pageControlsHtml("https://app.levrapage.com/", "trip", "https://levrapage.com");

  it("links to the app's report form for the page", () => {
    expect(html).toContain('href="https://app.levrapage.com/report?page=trip"');
  });

  it("adds a script-free back-to-top link", () => {
    expect(html).toContain('<a class="__qp-top" href="#" aria-label="Back to top">');
    expect(html).not.toMatch(/<script|on[a-z]+=/i);
  });

  it("adds a footer crediting levrapage.com with a link to sign up", () => {
    expect(html).toContain('<div class="__qp-foot">');
    expect(html).toMatch(/href="https:\/\/levrapage\.com\/"[^>]*>Powered by levrapage\.com</);
    expect(html).toMatch(/href="https:\/\/app\.levrapage\.com\/sign-up"[^>]*>Launch My Page</);
  });

  it("only hides Top on scroll where CSS supports it", () => {
    expect(html).toContain("@supports (animation-timeline: scroll())");
  });
});
