import { describe, expect, it } from "vitest";
import { handleInternal } from "./internal";

const SECRET = "s".repeat(40);

/** Just enough of R2Bucket for the internal API. */
function fakeBucket() {
  const objects = new Map<string, { body: ArrayBuffer; contentType?: string }>();
  const bucket = {
    async put(
      key: string,
      body: ArrayBuffer,
      options?: { httpMetadata?: { contentType?: string } },
    ) {
      objects.set(key, { body, contentType: options?.httpMetadata?.contentType });
    },
    async list({ prefix, cursor, limit }: { prefix: string; cursor?: string; limit: number }) {
      // Like R2, the cursor marks the last key returned, so deleting while paging is safe.
      const keys = [...objects.keys()]
        .filter((k) => k.startsWith(prefix) && (!cursor || k > cursor))
        .sort();
      const page = keys.slice(0, limit);
      const truncated = keys.length > limit;
      return {
        objects: page.map((key) => ({ key })),
        truncated,
        cursor: truncated ? page.at(-1) : undefined,
      };
    },
    async delete(keys: string[]) {
      for (const key of keys) objects.delete(key);
    },
  };
  return { bucket: bucket as unknown as R2Bucket, objects };
}

function call(
  path: string,
  init: RequestInit & { auth?: string | null } = {},
  secret: string | undefined = SECRET,
) {
  const { bucket, objects } = fakeBucket();
  const headers = new Headers(init.headers);
  if (init.auth !== null) headers.set("authorization", init.auth ?? `Bearer ${SECRET}`);
  const request = new Request(`https://pages.levrallc.com${path}`, { ...init, headers });
  return {
    promise: handleInternal(request, { SITES: bucket, INTERNAL_API_SECRET: secret }),
    objects,
    bucket,
  };
}

describe("handleInternal", () => {
  it("stores objects with their content type", async () => {
    const { promise, objects } = call("/_internal/objects/sites/p1/d1/css/a%20b.css", {
      method: "PUT",
      body: "body{}",
      headers: { "content-type": "text/css" },
    });
    expect((await promise)?.status).toBe(200);
    expect(objects.get("sites/p1/d1/css/a b.css")?.contentType).toBe("text/css");
  });

  it.each([
    ["missing", null],
    ["wrong", "Bearer nope"],
    ["prefix of the secret", `Bearer ${SECRET.slice(0, -1)}`],
  ])("ignores requests with a %s secret", async (_label, auth) => {
    const { promise } = call("/_internal/objects/sites/p/d/x", { method: "PUT", body: "x", auth });
    expect(await promise).toBeNull();
  });

  it("fails closed when the Worker has no secret configured", async () => {
    const { promise } = call(
      "/_internal/objects/sites/p/d/x",
      { method: "PUT", body: "x", auth: "Bearer " },
      "",
    );
    expect(await promise).toBeNull();
  });

  it.each(["other/x", "sites/../x", "sites/p/./x", "x/sites/y"])(
    "rejects the key %s",
    async (key) => {
      const { promise } = call(`/_internal/objects/${encodeURIComponent(key)}`, {
        method: "PUT",
        body: "x",
      });
      expect((await promise)?.status).toBe(400);
    },
  );

  it("deletes everything under a prefix, across list pages", async () => {
    const { bucket, objects } = fakeBucket();
    for (let i = 0; i < 1500; i++) objects.set(`sites/p1/d1/f${i}`, { body: new ArrayBuffer(0) });
    objects.set("sites/p2/d1/keep", { body: new ArrayBuffer(0) });
    const request = new Request("https://x/_internal/objects?prefix=sites/p1/", {
      method: "DELETE",
      headers: { authorization: `Bearer ${SECRET}` },
    });
    const response = await handleInternal(request, { SITES: bucket, INTERNAL_API_SECRET: SECRET });
    expect(await response?.json()).toEqual({ ok: true, deleted: 1500 });
    expect([...objects.keys()]).toEqual(["sites/p2/d1/keep"]);
  });

  it.each(["sites/", "sites", "uploads/", "other/p1/"])(
    "refuses to delete the broad prefix %j",
    async (prefix) => {
      const { promise } = call(`/_internal/objects?prefix=${prefix}`, { method: "DELETE" });
      expect((await promise)?.status).toBe(400);
    },
  );
});
