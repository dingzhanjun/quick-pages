import { defaultTreeAdapter, html as parse5Html, type DefaultTreeAdapterTypes } from "parse5";

type Document = DefaultTreeAdapterTypes.Document;
type Node = DefaultTreeAdapterTypes.ChildNode | DefaultTreeAdapterTypes.ParentNode;
type Element = DefaultTreeAdapterTypes.Element;

const { NS } = parse5Html;

/**
 * Adds Open Graph tags to a site's entry page so shared links get a title and preview image.
 * Runs after sanitizing, so every <img src> left is a local path. `pageUrl` is the page's public
 * address ending in "/" (e.g. https://pages.levrallc.com/trip/). Tags the owner already set win.
 */
export function addOpenGraph(document: Document, pageUrl: string): void {
  const head = findFirst(document, (el) => el.tagName === "head");
  if (!head) return;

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
  const image = firstImageUrl(document, pageUrl);

  add("property", "og:title", title);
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
}

/** Absolute URL of the first <img> that points at a real file (data: URIs aren't usable by crawlers). */
function firstImageUrl(document: Document, pageUrl: string): string | null {
  for (const img of findAll(
    document,
    (el) => el.tagName === "img" && el.namespaceURI === NS.HTML,
  )) {
    const src = attr(img, "src")?.trim();
    if (!src || /^data:/i.test(src)) continue;
    try {
      return new URL(src, pageUrl).toString();
    } catch {
      continue;
    }
  }
  return null;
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
