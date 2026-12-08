import { describe, expect, it } from "vitest";
import { handleInternal } from "./internal";
import { fakeKV, fakeR2 } from "./testing/fakes";

const SECRET = "s".repeat(40);
const PAGE_ID = "11111111-1111-4111-8111-111111111111";
const DEPLOY_ID = "22222222-2222-4222-8222-222222222222";

function setup(secret: string | undefined = SECRET) {
  const r2 = fakeR2();
  const kv = fakeKV();
  const call = (path: string, init: RequestInit & { auth?: string | null } = {}) => {
    const headers = new Headers(init.headers);
    if (init.auth !== null) headers.set("authorization", init.auth ?? `Bearer ${SECRET}`);
    const request = new Request(`https://pages.levrallc.com${path}`, { ...init, headers });
    return handleInternal(request, { SITES: r2.bucket, PAGES: kv.kv, INTERNAL_API_SECRET: secret });
  };
  return { call, objects: r2.objects, values: kv.values };
}

describe("handleInternal: objects", () => {
  it("stores objects with their content type", async () => {
    const { call, objects } = setup();
    const response = await call("/_internal/objects/sites/p1/d1/css/a%20b.css", {
      method: "PUT",
      body: "body{}",
      headers: { "content-type": "text/css" },
    });
    expect(response?.status).toBe(200);
    expect(objects.get("sites/p1/d1/css/a b.css")?.contentType).toBe("text/css");
  });

  it("reads back and deletes single objects", async () => {
    const { call, objects } = setup();
    await call("/_internal/objects/uploads/p1/d1.zip", { method: "PUT", body: "PK-zip" });
    const read = await call("/_internal/objects/uploads/p1/d1.zip", { method: "GET" });
    expect(await read?.text()).toBe("PK-zip");
    expect((await call("/_internal/objects/uploads/p1/nope.zip", { method: "GET" }))?.status).toBe(
      404,
    );
    await call("/_internal/objects/uploads/p1/d1.zip", { method: "DELETE" });
    expect(objects.size).toBe(0);
  });

  it.each([
    ["missing", null],
    ["wrong", "Bearer nope"],
    ["prefix of the secret", `Bearer ${SECRET.slice(0, -1)}`],
  ])("ignores requests with a %s secret", async (_label, auth) => {
    const { call } = setup();
    expect(
      await call("/_internal/objects/sites/p/d/x", { method: "PUT", body: "x", auth }),
    ).toBeNull();
  });

  it("fails closed when the Worker has no secret configured", async () => {
    const { call } = setup("");
    expect(
      await call("/_internal/objects/sites/p/d/x", { method: "PUT", body: "x", auth: "Bearer " }),
    ).toBeNull();
  });

  it.each(["other/x", "sites/../x", "sites/p/./x", "x/sites/y"])(
    "rejects the key %s",
    async (key) => {
      const { call } = setup();
      expect(
        (await call(`/_internal/objects/${encodeURIComponent(key)}`, { method: "PUT", body: "x" }))
          ?.status,
      ).toBe(400);
    },
  );

  it("deletes everything under a prefix, across list pages", async () => {
    const { call, objects } = setup();
    for (let i = 0; i < 1500; i++) objects.set(`sites/p1/d1/f${i}`, { bytes: new Uint8Array() });
    objects.set("sites/p2/d1/keep", { bytes: new Uint8Array() });
    const response = await call("/_internal/objects?prefix=sites/p1/", { method: "DELETE" });
    expect(await response?.json()).toEqual({ ok: true, deleted: 1500 });
    expect([...objects.keys()]).toEqual(["sites/p2/d1/keep"]);
  });

  it.each(["sites/", "sites", "uploads/", "other/p1/"])(
    "refuses to delete the broad prefix %j",
    async (prefix) => {
      const { call } = setup();
      expect(
        (await call(`/_internal/objects?prefix=${prefix}`, { method: "DELETE" }))?.status,
      ).toBe(400);
    },
  );
});

describe("handleInternal: pages", () => {
  const entry = { pageId: PAGE_ID, deployId: DEPLOY_ID, expiresAt: null, password: null };

  it("publishes and unpublishes a slug", async () => {
    const { call, values } = setup();
    const put = await call("/_internal/pages/travel-to-japan", {
      method: "PUT",
      body: JSON.stringify(entry),
    });
    expect(put?.status).toBe(200);
    expect(JSON.parse(values.get("travel-to-japan")!)).toEqual(entry);
    await call("/_internal/pages/travel-to-japan", { method: "DELETE" });
    expect(values.has("travel-to-japan")).toBe(false);
  });

  it.each([
    { ...entry, pageId: "../x" },
    { ...entry, expiresAt: "soon" },
    { ...entry, password: { hash: 1, version: 1 } },
    { deployId: DEPLOY_ID },
  ])("rejects the invalid entry %j", async (bad) => {
    const { call } = setup();
    expect(
      (await call("/_internal/pages/trip", { method: "PUT", body: JSON.stringify(bad) }))?.status,
    ).toBe(400);
  });

  it("rejects invalid slugs", async () => {
    const { call } = setup();
    expect(
      (await call("/_internal/pages/Bad_Slug", { method: "PUT", body: JSON.stringify(entry) }))
        ?.status,
    ).toBe(404);
  });
});
