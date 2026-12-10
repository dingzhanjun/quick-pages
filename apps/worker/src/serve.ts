import {
  signPasswordGrant,
  verifyPagePassword,
  verifyPasswordGrant,
  verifyPreviewGrant,
  type PageEntry,
} from "@quick-page/page-access";
import { PASSWORD_PAGE_POLICY, withSecurityHeaders } from "./headers";
import { escapeHtml, messagePage, passwordPage } from "./html";

export interface ServeEnv {
  SITES: R2Bucket;
  PAGES: KVNamespace;
  PAGE_SIGNING_SECRET?: string;
  /** The app's origin; hosted pages get "Report page" and "Launch My Page" links pointing there. */
  APP_URL?: string;
  /** The intro page; the "Powered by levrapage.com" footer links there. Falls back to APP_URL. */
  LANDING_URL?: string;
}

interface ServeOptions {
  privateCache: boolean;
  /** Our markup appended to the page's <body> (footer, plus controls on live pages), or null. */
  pageControls: string | null;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Entry page names, in order; mirrors INDEX_PAGES in packages/zip (which the upload check uses).
const INDEX_PAGES = ["index.html", "index.htm"] as const;
const PASSWORD_GRANT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Serves published pages: go.levrapage.com/<slug>/<path>. */
export async function serve(request: Request, env: ServeEnv): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const secret = env.PAGE_SIGNING_SECRET ?? "";

  if (url.pathname === "/_qp/preview" && method === "GET") return startPreview(url, secret);
  const unlock = /^\/_qp\/unlock\/([^/]+)$/.exec(url.pathname);
  if (unlock && method === "POST")
    return unlockPage(request, env, decodeURIComponent(unlock[1]!), secret);

  if (method !== "GET" && method !== "HEAD") {
    return message(405, "Not allowed", "This address only serves pages.", { Allow: "GET, HEAD" });
  }

  const match = /^\/([^/]+)(\/.*)?$/.exec(url.pathname);
  const slug = match?.[1];
  if (!slug || !SLUG.test(slug)) return notFound();
  if (match[2] === undefined) return redirect(`/${slug}/${url.search}`, 301);
  const rest = match[2].slice(1);

  // A valid preview cookie shows the owner/admin the pending deploy at the real address.
  const preview = await readPreview(request, slug, secret);
  if (preview)
    return serveFile(request, env, preview.pageId, preview.deployId, slug, rest, {
      privateCache: true,
      // Previews get the footer, so owners see the page as it will look, but not Top/Report.
      pageControls: env.APP_URL
        ? pageFooterHtml(env.APP_URL, env.LANDING_URL || env.APP_URL)
        : null,
    });

  const entry = await env.PAGES.get<PageEntry>(slug, "json");
  if (!entry) return notFound();
  if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
    return message(
      410,
      "This page has expired",
      "The owner chose to keep it online for a limited time.",
    );
  }
  if (entry.password) {
    const grant = await readCookieGrant(request, "qp-access", (token) =>
      verifyPasswordGrant(secret, token),
    );
    if (!grant || grant.slug !== slug || grant.version !== entry.password.version) {
      return passwordPrompt(slug, `/${slug}/${rest}`, false, 401);
    }
  }
  return serveFile(request, env, entry.pageId, entry.deployId, slug, rest, {
    privateCache: Boolean(entry.password),
    pageControls: env.APP_URL
      ? pageControlsHtml(env.APP_URL, slug, env.LANDING_URL || env.APP_URL)
      : null,
  });
}

async function serveFile(
  request: Request,
  env: ServeEnv,
  pageId: string,
  deployId: string,
  slug: string,
  rest: string,
  options: ServeOptions,
): Promise<Response> {
  const path = sitePath(rest);
  if (path === null) return notFound();
  const prefix = `sites/${pageId}/${deployId}/`;

  // A folder address tries each entry page name in turn (index.html, then index.htm).
  const isFolder = rest === "" || rest.endsWith("/");
  const candidates = isFolder
    ? INDEX_PAGES.map((name) => path.slice(0, -"index.html".length) + name)
    : [path];

  let object: R2ObjectBody | R2Object | null = null;
  try {
    for (const candidate of candidates) {
      object = await env.SITES.get(prefix + candidate, {
        onlyIf: request.headers,
        range: request.headers,
      });
      if (object) break;
    }
  } catch {
    return message(416, "Invalid range", "The requested range is not valid.");
  }

  if (!object) {
    // "/slug/about" → "/slug/about/" when about/ has an entry page, so relative links resolve.
    const last = path.split("/").at(-1) ?? "";
    if (!isFolder && !last.includes(".")) {
      for (const name of INDEX_PAGES) {
        if (await env.SITES.head(`${prefix}${path}/${name}`))
          return redirect(`/${slug}/${rest}/`, 301);
      }
    }
    const custom = await env.SITES.get(`${prefix}404.html`);
    if (custom) return fileResponse(request, custom, 404, options);
    return notFound();
  }
  return fileResponse(request, object, 200, options);
}

function fileResponse(
  request: Request,
  object: R2Object | R2ObjectBody,
  status: number,
  { privateCache, pageControls }: ServeOptions,
): Response {
  const headers = withSecurityHeaders();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Accept-Ranges", "bytes");
  const isHtml = (headers.get("Content-Type") ?? "").startsWith("text/html");
  headers.set(
    "Cache-Control",
    privateCache ? "private, no-store" : isHtml ? "no-cache" : "public, max-age=300",
  );

  // R2 returns metadata without a body when a conditional header (If-None-Match…) matched.
  if (!("body" in object)) return new Response(null, { status: 304, headers });

  let responseStatus = status;
  const range = object.range as { offset?: number; length?: number } | undefined;
  if (status === 200 && request.headers.has("range") && range) {
    const offset = range.offset ?? 0;
    const length = range.length ?? object.size - offset;
    headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("Content-Length", String(length));
    responseStatus = 206;
  } else {
    headers.set("Content-Length", String(object.size));
  }
  if (request.method === "HEAD") return new Response(null, { status: responseStatus, headers });

  if (isHtml && pageControls && responseStatus !== 206 && typeof HTMLRewriter !== "undefined") {
    headers.delete("Content-Length"); // the body grows by the appended controls
    const response = new Response(object.body, { status: responseStatus, headers });
    return new HTMLRewriter()
      .on("body", { element: (body) => void body.append(pageControls, { html: true }) })
      .transform(response);
  }
  return new Response(object.body, { status: responseStatus, headers });
}

/**
 * A quiet footer line added to the very bottom of every page (live and preview): "Powered by
 * levrapage.com" (links to the intro page) and "Launch My Page" (sign-up). It sits in the page
 * flow after the owner's content, not as a fixed widget. Script-free; class names are prefixed and
 * it sets its own type and spacing so the page's styles can't easily restyle it.
 */
export function pageFooterHtml(appUrl: string, landingUrl: string): string {
  const signUpHref = `${appUrl.replace(/\/$/, "")}/sign-up`;
  const landingHref = `${landingUrl.replace(/\/$/, "")}/`;
  const css = [
    // The bottom padding keeps the fixed controls on live pages from covering it.
    ".__qp-foot{display:block!important;box-sizing:border-box;width:100%;margin:0;padding:28px 16px 56px;clear:both;" +
      "background:transparent;font:13px/1.6 system-ui,sans-serif;color:#8a929e;text-align:center}",
    ".__qp-foot a{font:inherit;color:inherit;text-decoration:none}",
    ".__qp-foot a:hover{text-decoration:underline;text-underline-offset:2px}",
    ".__qp-foot .__qp-sep{margin:0 8px}",
  ].join("");
  return (
    `<style>${css}</style>` +
    `<div class="__qp-foot">` +
    `<a href="${escapeHtml(landingHref)}" target="_blank" rel="noopener">Powered by levrapage.com</a>` +
    `<span class="__qp-sep" aria-hidden="true">·</span>` +
    `<a href="${escapeHtml(signUpHref)}" target="_blank" rel="noopener">Launch My Page</a>` +
    `</div>`
  );
}

/**
 * Our markup added to the end of every live page's <body>: the footer (`pageFooterHtml`) plus
 * small fixed controls, "↑ Top" and "Report page". Script-free (hosted pages can't run
 * JavaScript): "#" jumps to the top, and where CSS scroll-driven animations are supported the Top
 * button stays hidden until the visitor scrolls. Class names are prefixed so they can't collide
 * with the page's own styles.
 */
export function pageControlsHtml(appUrl: string, slug: string, landingUrl: string): string {
  const reportHref = `${appUrl.replace(/\/$/, "")}/report?page=${encodeURIComponent(slug)}`;
  const css = [
    ".__qp-ctl{position:fixed;right:8px;bottom:8px;z-index:2147483647;display:flex;gap:6px;align-items:center}",
    ".__qp-ctl a{font:12px/1.4 system-ui,sans-serif;color:#444;background:rgba(255,255,255,.92);border:1px solid #ccc;border-radius:4px;padding:3px 8px;text-decoration:none}",
    ".__qp-ctl a:hover{background:#fff;color:#111}",
    "@supports (animation-timeline: scroll()){.__qp-top{animation:__qp-show linear both;animation-timeline:scroll(root);animation-range:0 200px}" +
      "@keyframes __qp-show{from{opacity:0;visibility:hidden}to{opacity:1;visibility:visible}}}",
  ].join("");
  return (
    pageFooterHtml(appUrl, landingUrl) +
    `<style>${css}</style>` +
    `<div class="__qp-ctl">` +
    `<a class="__qp-top" href="#" aria-label="Back to top">↑ Top</a>` +
    `<a href="${escapeHtml(reportHref)}" rel="nofollow noopener" target="_blank">Report page</a>` +
    `</div>`
  );
}

/**
 * Maps the part of the URL after /<slug>/ to a file path inside the site, or null if it tries to
 * leave the site (`..`, encoded slashes, backslashes, control characters).
 */
export function sitePath(rest: string): string | null {
  const segments = rest.split("/");
  const isDirectory = rest === "" || rest.endsWith("/");
  if (isDirectory) segments.pop();
  const decoded: string[] = [];
  for (const raw of segments) {
    let segment: string;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      return null;
    }
    // eslint-disable-next-line no-control-regex
    if (segment === "" || segment === "." || segment === ".." || /[/\\\u0000-\u001f]/.test(segment))
      return null;
    decoded.push(segment);
  }
  if (isDirectory) decoded.push("index.html");
  return decoded.join("/");
}

async function startPreview(url: URL, secret: string): Promise<Response> {
  const token = url.searchParams.get("token") ?? "";
  const grant = secret ? await verifyPreviewGrant(secret, token) : null;
  if (!grant)
    return message(403, "Preview link expired", "Open the preview again from your dashboard.");
  const headers = new Headers({ Location: `/${grant.slug}/` });
  headers.append("Set-Cookie", cookie(url, "qp-preview", token, `/${grant.slug}/`, 60 * 60));
  return new Response(null, { status: 303, headers: withSecurityHeaders(headers) });
}

async function readPreview(request: Request, slug: string, secret: string) {
  const grant = await readCookieGrant(request, "qp-preview", (token) =>
    verifyPreviewGrant(secret, token),
  );
  return grant?.slug === slug ? grant : null;
}

async function unlockPage(
  request: Request,
  env: ServeEnv,
  slug: string,
  secret: string,
): Promise<Response> {
  if (!SLUG.test(slug)) return notFound();
  const form = await request.formData().catch(() => null);
  const password = String(form?.get("password") ?? "");
  const requested = String(form?.get("next") ?? "");
  // Only ever redirect back into the same page.
  const next =
    requested.startsWith(`/${slug}/`) && !requested.startsWith("//") ? requested : `/${slug}/`;

  const entry = await env.PAGES.get<PageEntry>(slug, "json");
  if (!entry?.password) return redirect(next, 303);
  if (!secret || !(await verifyPagePassword(secret, entry.pageId, password, entry.password.hash))) {
    return passwordPrompt(slug, next, true, 401);
  }
  const token = await signPasswordGrant(
    secret,
    { slug, version: entry.password.version },
    Date.now() + PASSWORD_GRANT_TTL_MS,
  );
  const headers = new Headers({ Location: next });
  headers.append(
    "Set-Cookie",
    cookie(new URL(request.url), "qp-access", token, `/${slug}/`, PASSWORD_GRANT_TTL_MS / 1000),
  );
  return new Response(null, { status: 303, headers: withSecurityHeaders(headers) });
}

/**
 * Cookies are scoped to the page's path, so every page's grant is separate. On HTTPS they use the
 * __Secure- prefix (path-scoped cookies can't use __Host-).
 */
function cookie(
  url: URL,
  name: string,
  value: string,
  path: string,
  maxAgeSeconds: number,
): string {
  const secure = url.protocol === "https:";
  return `${secure ? "__Secure-" : ""}${name}=${value}; Path=${path}; Max-Age=${Math.floor(maxAgeSeconds)}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

async function readCookieGrant<T>(
  request: Request,
  name: string,
  verify: (token: string) => Promise<T | null>,
): Promise<T | null> {
  const secure = new URL(request.url).protocol === "https:";
  const wanted = `${secure ? "__Secure-" : ""}${name}`;
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === wanted) {
      const grant = await verify(value.join("="));
      if (grant) return grant;
    }
  }
  return null;
}

function passwordPrompt(slug: string, next: string, error: boolean, status: number): Response {
  const headers = withSecurityHeaders(
    new Headers({ "Content-Type": "text/html; charset=utf-8" }),
    PASSWORD_PAGE_POLICY,
  );
  headers.set("Cache-Control", "private, no-store");
  return new Response(passwordPage(slug, next, error), { status, headers });
}

export function notFound(): Response {
  return message(
    404,
    "Page not found",
    "There is no page at this address. Check the link and try again.",
  );
}

function message(
  status: number,
  title: string,
  text: string,
  extra: Record<string, string> = {},
): Response {
  const headers = withSecurityHeaders(
    new Headers({ "Content-Type": "text/html; charset=utf-8", ...extra }),
  );
  headers.set("Cache-Control", "no-store");
  return new Response(messagePage(title, text), { status, headers });
}

function redirect(location: string, status: 301 | 303): Response {
  return new Response(null, {
    status,
    headers: withSecurityHeaders(new Headers({ Location: location })),
  });
}
