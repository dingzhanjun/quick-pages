import { createHash } from "node:crypto";
import { defaultTreeAdapter, html as parse5Html, type DefaultTreeAdapterTypes } from "parse5";

type Document = DefaultTreeAdapterTypes.Document;
type Node = DefaultTreeAdapterTypes.ChildNode | DefaultTreeAdapterTypes.ParentNode;
type Element = DefaultTreeAdapterTypes.Element;

const { NS } = parse5Html;

/** An image file extracted from an embedded (data:) <img>, to be published with the site. */
export interface ExtractedImage {
  path: string;
  body: Uint8Array;
  contentType: string;
}

/** Image types link-preview crawlers accept, with the file extension used when extracting. */
const PREVIEW_IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};
const MAX_PREVIEW_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Adds Open Graph tags to a site's entry page so shared links get a title and preview image.
 * Runs after sanitizing, so every <img src> left is local or an embedded data: image. `pageUrl` is
 * the page's public address ending in "/" (e.g. https://go.levrapage.com/trip/). Tags the owner
 * already set in the HTML win, except og:description when `description` is given: that's the text
 * the owner typed on the upload form, so it replaces any og:description in the page. If the first
 * image is embedded, it is extracted to a file (returned, for the caller to publish) and used as
 * the preview image; the page itself still embeds it.
 */
export function addOpenGraph(
  document: Document,
  pageUrl: string,
  description?: string,
): ExtractedImage | null {
  const head = findFirst(document, (el) => el.tagName === "head");
  if (!head) return null;

  if (description) {
    for (const meta of findAll(head, (el) => el.tagName === "meta")) {
      if ((attr(meta, "property") ?? attr(meta, "name"))?.toLowerCase() === "og:description") {
        defaultTreeAdapter.detachNode(meta);
      }
    }
  }

  const existing = new Set(
    findAll(head, (el) => el.tagName === "meta")
      .map((el) => attr(el, "property") ?? attr(el, "name"))
      .filter((v): v is string => Boolean(v))
      .map((v) => v.toLowerCase()),
  );
  const tags: [string, string, string][] = [];
  const add = (key: "property" | "name", name: string, content: string | null) => {
    if (content && !existing.has(name)) tags.push([key, name, content]);
  };

  const title =
    textOf(findFirst(head, (el) => el.tagName === "title")) ||
    textOf(findFirst(document, (el) => el.tagName === "h1" && el.namespaceURI === NS.HTML));
  const preview = existing.has("og:image") ? null : findPreviewImage(document, pageUrl);
  const image = preview?.url ?? null;

  add("property", "og:title", title);
  add("property", "og:description", description ?? null);
  add("property", "og:type", "website");
  add("property", "og:url", pageUrl);
  add("property", "og:image", image);
  add("name", "twitter:card", image ? "summary_large_image" : "summary");

  for (const [key, name, content] of tags) {
    const meta = defaultTreeAdapter.createElement("meta", NS.HTML, [
      { name: key, value: name },
      { name: "content", value: content },
    ]);
    defaultTreeAdapter.appendChild(head, meta);
  }
  return preview?.extracted ?? null;
}

/**
 * The first usable <img>: a file in the site, or an embedded image that can be extracted to one.
 * Embedded images in unsupported formats (e.g. SVG), too large, or malformed are skipped.
 */
function findPreviewImage(
  document: Document,
  pageUrl: string,
): { url: string; extracted: ExtractedImage | null } | null {
  for (const img of findAll(
    document,
    (el) => el.tagName === "img" && el.namespaceURI === NS.HTML,
  )) {
    const src = attr(img, "src")?.trim();
    if (!src) continue;
    if (/^data:/i.test(src)) {
      const extracted = extractDataImage(src);
      if (extracted) return { url: new URL(extracted.path, pageUrl).toString(), extracted };
      continue;
    }
    try {
      return { url: new URL(src, pageUrl).toString(), extracted: null };
    } catch {
      continue;
    }
  }
  return null;
}

/** Decodes a base64 data: image into a file named after its content hash, or null if unusable. */
export function extractDataImage(src: string): ExtractedImage | null {
  const match = /^data:([^;,]+)((?:;[^;,]*)*);base64,(.*)$/i.exec(src.replace(/\s+/g, ""));
  if (!match) return null;
  const mediaType = match[1]!.toLowerCase();
  const ext = PREVIEW_IMAGE_TYPES[mediaType];
  if (!ext) return null;
  const base64 = match[3]!;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length * 0.75 > MAX_PREVIEW_IMAGE_BYTES)
    return null;
  const body = new Uint8Array(Buffer.from(base64, "base64"));
  if (body.byteLength === 0) return null;
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 12);
  return {
    path: `og-image-${hash}.${ext}`,
    body,
    contentType: mediaType === "image/jpg" ? "image/jpeg" : mediaType,
  };
}

function textOf(el: Element | null): string | null {
  if (!el) return null;
  let text = "";
  const walk = (node: Node) => {
    if (node.nodeName === "#text") text += (node as DefaultTreeAdapterTypes.TextNode).value;
    if ("childNodes" in node) node.childNodes.forEach(walk);
  };
  walk(el);
  const clean = text.replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, 200) : null;
}

function attr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => a.name.toLowerCase() === name)?.value;
}

function findAll(root: Node, match: (el: Element) => boolean): Element[] {
  const found: Element[] = [];
  const walk = (node: Node) => {
    if ("tagName" in node && match(node)) found.push(node);
    if ("childNodes" in node) node.childNodes.forEach(walk);
  };
  walk(root);
  return found;
}

function findFirst(root: Node, match: (el: Element) => boolean): Element | null {
  return findAll(root, match)[0] ?? null;
}
