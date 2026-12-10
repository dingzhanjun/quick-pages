import { html as parse5Html, parse, serialize, type DefaultTreeAdapterTypes } from "parse5";
import { sanitizeInlineStyle, sanitizeStylesheet } from "./css";
import { addOpenGraph, type ExtractedImage } from "./opengraph";
import type { IssueSink } from "./report";
import { classifyUrl, type UrlClass, type UrlContext } from "./urls";

type ParentNode = DefaultTreeAdapterTypes.ParentNode;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type Element = DefaultTreeAdapterTypes.Element;
type Attribute = Element["attrs"][number];

const { NS } = parse5Html;

/** HTML elements kept as-is (their attributes are still sanitized). */
const HTML_ALLOWED = new Set(
  (
    "html head body title meta link style a abbr address area article aside audio b bdi bdo " +
    "blockquote br caption center cite code col colgroup data dd del details dfn dialog div dl dt " +
    "em fieldset figcaption figure font footer h1 h2 h3 h4 h5 h6 header hgroup hr i iframe img ins " +
    "kbd label legend li main map mark menu meter nav ol p picture pre progress q rp rt ruby s samp " +
    "search section small source span strong sub summary sup table tbody td tfoot th thead time tr " +
    "track u ul var video wbr"
  ).split(" "),
);

/** HTML elements removed together with their content. */
const HTML_REMOVED = new Set(
  (
    "script noscript object embed applet frame frameset noframes base template portal input " +
    "textarea select datalist option optgroup output param"
  ).split(" "),
);

/** SVG elements kept (compared lowercased). Scripts, foreignObject and animations are dropped. */
const SVG_ALLOWED = new Set(
  (
    "svg g path rect circle ellipse line polyline polygon text tspan textpath defs symbol use " +
    "lineargradient radialgradient stop clippath mask pattern image title desc marker filter " +
    "metadata switch view style a feblend fecolormatrix fecomponenttransfer fecomposite " +
    "feconvolvematrix fediffuselighting fedisplacementmap fedistantlight fedropshadow feflood " +
    "fefunca fefuncb fefuncg fefuncr fegaussianblur femerge femergenode femorphology feoffset " +
    "fepointlight fespecularlighting fespotlight fetile feturbulence"
  ).split(" "),
);

/** Attributes dropped wherever they appear. `integrity` would break because files get rewritten. */
const DROPPED_ATTRIBUTES = new Set([
  "srcdoc",
  "formaction",
  "action",
  "ping",
  "manifest",
  "integrity",
]);

/** Attributes that only navigate (never load anything into the page). */
const LINK_ATTRIBUTES = new Set(["cite", "longdesc"]);

const ALLOWED_LINK_RELS = new Set([
  "stylesheet",
  "icon",
  "shortcut",
  "apple-touch-icon",
  "mask-icon",
]);

/** Sanitizes one HTML document: no scripts, no forms, no external resources. */
export function sanitizeHtml(
  source: string,
  ctx: UrlContext,
  sink: IssueSink,
  options: {
    openGraphUrl?: string;
    /** Owner-chosen og:description; replaces any in the page. */
    openGraphDescription?: string;
    onExtractedImage?: (image: ExtractedImage) => void;
  } = {},
): string {
  const document = parse(source);
  sanitizeChildren(document, ctx, sink);
  if (options.openGraphUrl) {
    const extracted = addOpenGraph(document, options.openGraphUrl, options.openGraphDescription);
    if (extracted) options.onExtractedImage?.(extracted);
  }
  return serialize(document);
}

function sanitizeChildren(parent: ParentNode, ctx: UrlContext, sink: IssueSink): void {
  for (const child of [...parent.childNodes]) {
    if (isText(child) && isElement(parent) && parent.tagName.toLowerCase() === "style") {
      child.value = sanitizeStylesheet(child.value, ctx, sink);
      continue;
    }
    if (!isElement(child)) continue;

    const action = decide(child);
    if (action.type === "remove") {
      sink(action.rule, describe(child));
      detach(child);
      continue;
    }
    sanitizeChildren(child, ctx, sink);
    if (action.type === "unwrap") {
      sink("element-unwrapped", `<${child.tagName}>`);
      unwrap(child);
      continue;
    }
    if (!sanitizeElement(child, ctx, sink)) detach(child);
  }
}

type Decision =
  { type: "keep" | "unwrap" } | { type: "remove"; rule: "script-removed" | "element-removed" };

function decide(el: Element): Decision {
  const tag = el.tagName.toLowerCase();
  if (el.namespaceURI === NS.SVG) {
    if (tag === "script") return { type: "remove", rule: "script-removed" };
    return SVG_ALLOWED.has(tag) ? { type: "keep" } : { type: "remove", rule: "element-removed" };
  }
  if (el.namespaceURI !== NS.HTML) return { type: "remove", rule: "element-removed" };
  if (tag === "script") return { type: "remove", rule: "script-removed" };
  if (HTML_REMOVED.has(tag)) return { type: "remove", rule: "element-removed" };
  if (HTML_ALLOWED.has(tag)) return { type: "keep" };
  // <form>, <button> and unknown/custom elements: keep the content, drop the element.
  return { type: "unwrap" };
}

/** Sanitizes attributes and element-specific rules. Returns false if the element must go. */
function sanitizeElement(el: Element, ctx: UrlContext, sink: IssueSink): boolean {
  const tag = el.tagName.toLowerCase();
  const isSvg = el.namespaceURI === NS.SVG;

  if (!isSvg && tag === "meta" && getAttr(el, "http-equiv") !== undefined) {
    sink("element-removed", describe(el));
    return false;
  }
  if (!isSvg && tag === "iframe") return sanitizeIframe(el, sink);
  if (!isSvg && tag === "link") return sanitizeLink(el, ctx, sink);

  for (const attr of [...el.attrs]) {
    const name = attr.name.toLowerCase();
    if (name.startsWith("on")) {
      sink("event-handler-removed", `${attrName(attr)} on <${el.tagName}>`);
      removeAttr(el, attr);
    } else if (DROPPED_ATTRIBUTES.has(name)) {
      if (name !== "integrity") sink("attribute-removed", `${attrName(attr)} on <${el.tagName}>`);
      removeAttr(el, attr);
    } else if (name === "style") {
      const css = sanitizeInlineStyle(attr.value, ctx, sink);
      if (css.trim() === "") removeAttr(el, attr);
      else attr.value = css;
    } else if (name === "srcset") {
      sanitizeSrcset(el, attr, ctx, sink);
    } else if (isNavigationAttr(tag, name)) {
      const result = classifyUrl(attr.value, ctx);
      if (result.type === "data" || result.type === "unsafe") {
        sink("unsafe-url-removed", `${attrName(attr)}="${attr.value}" on <${el.tagName}>`);
        removeAttr(el, attr);
      } else {
        applyRewrite(attr, result, sink);
      }
    } else if (isResourceAttr(tag, name, isSvg)) {
      const result = classifyUrl(attr.value, ctx);
      const allowData = result.type === "data" && result.mediaType.startsWith("image/");
      const allowFragment = result.type === "fragment" && isSvg;
      if (result.type === "local" || result.type === "empty" || allowData || allowFragment) {
        applyRewrite(attr, result, sink);
      } else {
        const rule =
          result.type === "external" ? "external-resource-removed" : "unsafe-url-removed";
        sink(rule, `${attrName(attr)}="${attr.value}" on <${el.tagName}>`);
        removeAttr(el, attr);
        // Without its source these elements are just broken placeholders.
        if (["img", "source", "track", "image", "use"].includes(tag)) return false;
      }
    }
  }
  if (
    !isSvg &&
    tag === "img" &&
    getAttr(el, "src") === undefined &&
    getAttr(el, "srcset") === undefined
  ) {
    return false;
  }
  return true;
}

function isNavigationAttr(tag: string, name: string): boolean {
  if (LINK_ATTRIBUTES.has(name)) return true;
  return name === "href" && (tag === "a" || tag === "area");
}

function isResourceAttr(tag: string, name: string, isSvg: boolean): boolean {
  if (name === "src" || name === "poster" || name === "background") return true;
  return isSvg && name === "href" && tag !== "a";
}

function applyRewrite(attr: Attribute, result: UrlClass, sink: IssueSink): void {
  if (result.type === "local" && result.rewritten) {
    attr.value = result.url;
    sink("path-rewritten", result.url);
  }
}

function sanitizeSrcset(el: Element, attr: Attribute, ctx: UrlContext, sink: IssueSink): void {
  const kept: string[] = [];
  for (const candidate of attr.value
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)) {
    const [url = "", ...descriptor] = candidate.split(/\s+/);
    const result = classifyUrl(url, ctx);
    if (result.type === "local") {
      if (result.rewritten) sink("path-rewritten", result.url);
      kept.push([result.url, ...descriptor].join(" "));
    } else {
      const rule = result.type === "external" ? "external-resource-removed" : "unsafe-url-removed";
      sink(rule, `srcset candidate "${url}" on <${el.tagName}>`);
    }
  }
  if (kept.length > 0) attr.value = kept.join(", ");
  else removeAttr(el, attr);
}

function sanitizeLink(el: Element, ctx: UrlContext, sink: IssueSink): boolean {
  const rels = (getAttr(el, "rel") ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!rels.some((r) => ALLOWED_LINK_RELS.has(r))) {
    sink("element-removed", describe(el));
    return false;
  }
  const href = el.attrs.find((a) => a.name === "href");
  const result = href ? classifyUrl(href.value, ctx) : null;
  if (!href || result?.type !== "local") {
    const rule = result?.type === "external" ? "external-resource-removed" : "element-removed";
    sink(rule, describe(el));
    return false;
  }
  applyRewrite(href, result, sink);
  el.attrs = el.attrs.filter(
    (a) => !a.name.toLowerCase().startsWith("on") && a.name !== "integrity",
  );
  return true;
}

/** Only YouTube and Google Maps embeds are allowed; YouTube is switched to youtube-nocookie. */
function sanitizeIframe(el: Element, sink: IssueSink): boolean {
  const src = getAttr(el, "src") ?? "";
  const embed = embedUrl(src);
  if (!embed) {
    sink("iframe-removed", src ? `<iframe src="${src}">` : "<iframe> without src");
    return false;
  }
  el.attrs = el.attrs.filter((a) => {
    const name = a.name.toLowerCase();
    return !name.startsWith("on") && !DROPPED_ATTRIBUTES.has(name) && name !== "referrerpolicy";
  });
  setAttr(el, "src", embed);
  // YouTube refuses to play embeds that send no referrer.
  setAttr(el, "referrerpolicy", "strict-origin-when-cross-origin");
  return true;
}

export function embedUrl(raw: string): string | null {
  let url: URL;
  try {
    const trimmed = raw.trim();
    url = new URL(trimmed.startsWith("//") ? `https:${trimmed}` : trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname;
  if (
    (host === "www.youtube.com" || host === "youtube.com" || host === "www.youtube-nocookie.com") &&
    url.pathname.startsWith("/embed/")
  ) {
    url.hostname = "www.youtube-nocookie.com";
    return url.toString();
  }
  if (host === "www.google.com" && url.pathname.startsWith("/maps/embed")) return url.toString();
  return null;
}

function isText(node: ChildNode): node is DefaultTreeAdapterTypes.TextNode {
  return node.nodeName === "#text";
}

function isElement(node: ChildNode | ParentNode): node is Element {
  return "tagName" in node;
}

function detach(node: ChildNode): void {
  const siblings = node.parentNode?.childNodes;
  if (!siblings) return;
  siblings.splice(siblings.indexOf(node), 1);
  node.parentNode = null;
}

function unwrap(el: Element): void {
  const parent = el.parentNode;
  if (!parent) return;
  for (const child of el.childNodes) child.parentNode = parent;
  parent.childNodes.splice(parent.childNodes.indexOf(el), 1, ...el.childNodes);
}

function getAttr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => a.name.toLowerCase() === name)?.value;
}

function setAttr(el: Element, name: string, value: string): void {
  const existing = el.attrs.find((a) => a.name.toLowerCase() === name);
  if (existing) existing.value = value;
  else el.attrs.push({ name, value });
}

function removeAttr(el: Element, attr: Attribute): void {
  el.attrs = el.attrs.filter((a) => a !== attr);
}

function attrName(attr: Attribute): string {
  return attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name;
}

/** Short, readable form of an element for the report, e.g. `<script src="app.js">`. */
function describe(el: Element): string {
  const interesting = el.attrs
    .filter((a) => ["src", "href", "rel", "http-equiv", "type"].includes(a.name.toLowerCase()))
    .map((a) => `${attrName(a)}="${a.value}"`);
  return `<${[el.tagName, ...interesting].join(" ")}>`;
}
