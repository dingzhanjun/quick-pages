import type { PageEntry } from "@quick-page/page-access";
/**
 * Internal storage API used by apps/web (on the VPS) to write and delete page files, so that
 * Cloudflare credentials never leave Cloudflare. Every request needs the shared secret; anything
 * else gets the same 404 as a missing page so the API isn't advertised.
 *
 *   PUT    /_internal/objects/<key>            body = file bytes, Content-Type = file type
 *   GET    /_internal/objects/<key>            the object's bytes (e.g. an original ZIP to reprocess)
 *   DELETE /_internal/objects/<key>            deletes one object
 *   DELETE /_internal/objects?prefix=<prefix>  deletes every object under the prefix
 *   PUT    /_internal/pages/<slug>              body = PageEntry JSON; publishes the slug
 *   DELETE /_internal/pages/<slug>              unpublishes the slug
 */

export const INTERNAL_PREFIX = "/_internal/";

const ALLOWED_KEY_PREFIXES = ["sites/", "uploads/"];

export interface InternalEnv {
  SITES: R2Bucket;
  PAGES: KVNamespace;
  INTERNAL_API_SECRET?: string;
}

export async function handleInternal(request: Request, env: InternalEnv): Promise<Response | null> {
  if (!authorized(request, env.INTERNAL_API_SECRET)) return null;
  const url = new URL(request.url);
  const path = url.pathname.slice(INTERNAL_PREFIX.length);

  if (path.startsWith("objects/")) {
    const key = decodeURIComponent(path.slice("objects/".length));
    if (!isAllowedKey(key)) return json({ error: "invalid key" }, 400);
    if (request.method === "PUT") {
      const contentType = request.headers.get("content-type") ?? "application/octet-stream";
      await env.SITES.put(key, await request.arrayBuffer(), { httpMetadata: { contentType } });
      return json({ ok: true });
    }
    if (request.method === "GET") {
      const object = await env.SITES.get(key);
      if (!object) return json({ error: "not found" }, 404);
      return new Response(object.body, { headers: { "Content-Type": "application/octet-stream" } });
    }
    if (request.method === "DELETE") {
      await env.SITES.delete(key);
      return json({ ok: true });
    }
  }

  if (path === "objects" && request.method === "DELETE") {
    const prefix = url.searchParams.get("prefix") ?? "";
    // A prefix must name at least one folder level below sites/ or uploads/, never the root.
    if (
      !isAllowedKey(prefix) ||
      !prefix.endsWith("/") ||
      prefix.split("/").filter(Boolean).length < 2
    ) {
      return json({ error: "invalid prefix" }, 400);
    }
    let deleted = 0;
    let cursor: string | undefined;
    do {
      const page = await env.SITES.list({ prefix, cursor, limit: 1000 });
      if (page.objects.length > 0) {
        await env.SITES.delete(page.objects.map((o) => o.key));
        deleted += page.objects.length;
      }
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return json({ ok: true, deleted });
  }

  const page = /^pages\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path);
  if (page) {
    const slug = page[1]!;
    if (request.method === "DELETE") {
      await env.PAGES.delete(slug);
      return json({ ok: true });
    }
    if (request.method === "PUT") {
      const entry = parsePageEntry(await request.json().catch(() => null));
      if (!entry) return json({ error: "invalid page entry" }, 400);
      await env.PAGES.put(slug, JSON.stringify(entry));
      return json({ ok: true });
    }
  }

  return json({ error: "not found" }, 404);
}

function parsePageEntry(value: unknown): PageEntry | null {
  const v = value as Partial<PageEntry> | null;
  const id = /^[0-9a-f-]{36}$/;
  if (!v || typeof v.pageId !== "string" || !id.test(v.pageId)) return null;
  if (typeof v.deployId !== "string" || !id.test(v.deployId)) return null;
  if (v.expiresAt !== null && typeof v.expiresAt !== "number") return null;
  const pw = v.password;
  if (pw !== null && (typeof pw?.hash !== "string" || typeof pw.version !== "number")) return null;
  return { pageId: v.pageId, deployId: v.deployId, expiresAt: v.expiresAt, password: pw };
}

function isAllowedKey(key: string): boolean {
  if (!ALLOWED_KEY_PREFIXES.some((p) => key.startsWith(p))) return false;
  return !key.split("/").some((segment) => segment === ".." || segment === ".");
}

function authorized(request: Request, secret: string | undefined): boolean {
  if (!secret || secret.length < 32) return false; // misconfigured: fail closed
  const header = request.headers.get("authorization") ?? "";
  return constantTimeEqual(header, `Bearer ${secret}`);
}

function constantTimeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
