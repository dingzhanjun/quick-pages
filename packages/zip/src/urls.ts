import { resolveWithinSite } from "./paths";

export type UrlClass =
  | { type: "empty" | "fragment" }
  /** Same-site path: relative, or root-absolute (already rewritten under /<slug>/). */
  | { type: "local"; url: string; rewritten: boolean }
  | { type: "external"; url: string }
  | { type: "contact"; url: string }
  | { type: "data"; mediaType: string }
  | { type: "unsafe"; url: string };

export interface UrlContext {
  /** Site-relative path of the file containing the URL. */
  file: string;
  slug: string;
}

/**
 * Classifies a URL from an HTML attribute or CSS `url()` the way a browser would read it,
 * and rewrites root-absolute paths (`/css/a.css`) to `/<slug>/css/a.css`.
 */
export function classifyUrl(raw: string, ctx: UrlContext): UrlClass {
  // Browsers strip leading/trailing C0 controls and spaces, drop tabs/newlines anywhere,
  // and treat "\" like "/" — so "java\nscript:" and "/\evil.com" must be read accordingly.
  const url = raw
    .replace(/[\t\n\r]/g, "")
    // eslint-disable-next-line no-control-regex
    .replace(/^[\u0000- ]+|[\u0000- ]+$/g, "")
    .replace(/\\/g, "/");
  if (url === "") return { type: "empty" };
  if (url.startsWith("#")) return { type: "fragment" };

  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url)?.[1]?.toLowerCase();
  if (scheme !== undefined) {
    if (scheme === "http" || scheme === "https") return { type: "external", url };
    if (scheme === "mailto" || scheme === "tel") return { type: "contact", url };
    if (scheme === "data") {
      const mediaType = /^data:([^;,]*)/i.exec(url)?.[1]?.trim().toLowerCase() ?? "";
      return { type: "data", mediaType };
    }
    return { type: "unsafe", url };
  }
  if (url.startsWith("//")) return { type: "external", url };

  const split = url.search(/[?#]/);
  const pathPart = split === -1 ? url : url.slice(0, split);
  const suffix = split === -1 ? "" : url.slice(split);
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    return { type: "unsafe", url };
  }

  if (url.startsWith("/")) {
    if (resolveWithinSite("index.html", `.${decoded}`) === null) return { type: "unsafe", url };
    return { type: "local", url: `/${ctx.slug}${pathPart}${suffix}`, rewritten: true };
  }
  if (resolveWithinSite(ctx.file, decoded) === null) return { type: "unsafe", url };
  return { type: "local", url, rewritten: false };
}
