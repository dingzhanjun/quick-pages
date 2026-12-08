/** In-memory stand-ins for the R2 and KV bindings, covering only what the Worker uses. */

interface StoredObject {
  bytes: Uint8Array;
  contentType?: string;
}

export function fakeR2() {
  const objects = new Map<string, StoredObject>();
  const etag = (key: string) => `"etag-${key.length}-${objects.get(key)?.bytes.length}"`;

  function meta(key: string, stored: StoredObject) {
    return {
      key,
      size: stored.bytes.length,
      httpEtag: etag(key),
      writeHttpMetadata(headers: Headers) {
        if (stored.contentType) headers.set("Content-Type", stored.contentType);
      },
    };
  }

  const bucket = {
    async put(
      key: string,
      body: ArrayBuffer | string,
      options?: { httpMetadata?: { contentType?: string } },
    ) {
      const bytes =
        typeof body === "string" ? new TextEncoder().encode(body) : new Uint8Array(body);
      objects.set(key, { bytes, contentType: options?.httpMetadata?.contentType });
    },
    async head(key: string) {
      const stored = objects.get(key);
      return stored ? meta(key, stored) : null;
    },
    async get(key: string, options?: { onlyIf?: Headers; range?: Headers }) {
      const stored = objects.get(key);
      if (!stored) return null;
      if (options?.onlyIf?.get("if-none-match") === etag(key)) return meta(key, stored);
      let bytes = stored.bytes;
      let range: { offset: number; length: number } | undefined;
      const match = /^bytes=(\d+)-(\d*)$/.exec(options?.range?.get("range") ?? "");
      if (match) {
        const offset = Number(match[1]);
        const end = match[2] ? Number(match[2]) : bytes.length - 1;
        range = { offset, length: end - offset + 1 };
        bytes = bytes.slice(offset, end + 1);
      }
      return { ...meta(key, stored), range, body: new Response(bytes).body };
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
    async delete(keys: string | string[]) {
      for (const key of [keys].flat()) objects.delete(key);
    },
  };
  return { bucket: bucket as unknown as R2Bucket, objects };
}

export function fakeKV() {
  const values = new Map<string, string>();
  const kv = {
    async get(key: string, type?: string) {
      const value = values.get(key);
      if (value === undefined) return null;
      return type === "json" ? JSON.parse(value) : value;
    },
    async put(key: string, value: string) {
      values.set(key, value);
    },
    async delete(key: string) {
      values.delete(key);
    },
  };
  return { kv: kv as unknown as KVNamespace, values };
}
