/**
 * Internal storage API used by apps/web (on the VPS) to write and delete page files, so that
 * Cloudflare credentials never leave Cloudflare. Every request needs the shared secret; anything
 * else gets the same 404 as a missing page so the API isn't advertised.
 *
 *   PUT    /_internal/objects/<key>            body = file bytes, Content-Type = file type
 *   DELETE /_internal/objects?prefix=<prefix>  deletes every object under the prefix
 */
export const INTERNAL_PREFIX = "/_internal/";

const ALLOWED_KEY_PREFIXES = ["sites/", "uploads/"];

export interface InternalEnv {
  SITES: R2Bucket;
  INTERNAL_API_SECRET?: string;
}

export async function handleInternal(request: Request, env: InternalEnv): Promise<Response | null> {
  if (!authorized(request, env.INTERNAL_API_SECRET)) return null;
  const url = new URL(request.url);
  const path = url.pathname.slice(INTERNAL_PREFIX.length);

  if (path.startsWith("objects/") && request.method === "PUT") {
    const key = decodeURIComponent(path.slice("objects/".length));
    if (!isAllowedKey(key)) return json({ error: "invalid key" }, 400);
    const contentType = request.headers.get("content-type") ?? "application/octet-stream";
    await env.SITES.put(key, await request.arrayBuffer(), { httpMetadata: { contentType } });
    return json({ ok: true });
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

  return json({ error: "not found" }, 404);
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
