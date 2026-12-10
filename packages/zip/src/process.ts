import { classifyFile } from "./content-types";
import { sanitizeStylesheet } from "./css";
import { ZipError } from "./errors";
import { sanitizeHtml } from "./html";
import { DEFAULT_ZIP_LIMITS, type ZipLimits } from "./limits";
import { detectRootFolder, isIgnoredPath, isIndexPage } from "./paths";
import { openZip, type RawEntry } from "./read-zip";
import { ReportBuilder, type SanitizerReport } from "./report";
import { checkSvg } from "./svg";

export interface SiteFile {
  /** Path relative to the site root, e.g. "css/style.css". */
  path: string;
  body: Uint8Array;
  contentType: string;
}

export interface ProcessedSite {
  files: SiteFile[];
  totalSize: number;
  report: SanitizerReport;
}

export interface ProcessOptions {
  /** The page slug; root-absolute paths are rewritten to /<slug>/... */
  slug: string;
  limits?: ZipLimits;
  /**
   * The page's public address ending in "/" (e.g. https://go.levrapage.com/trip/). When set, the
   * entry page (root index.html / index.htm) gets Open Graph tags for link previews.
   */
  pageUrl?: string;
  /** Owner-chosen text for link previews (og:description on the entry page); optional. */
  ogDescription?: string;
}

/**
 * Validates, extracts and sanitizes an uploaded website ZIP. Throws ZipError when the ZIP must be
 * rejected outright; otherwise returns the publishable files plus a report of what was changed.
 */
export async function processZip(
  data: Uint8Array,
  options: ProcessOptions,
): Promise<ProcessedSite> {
  const zip = await openZip(data, options.limits ?? DEFAULT_ZIP_LIMITS);
  const report = new ReportBuilder();
  try {
    const candidates = zip.files.filter((f) => !isIgnoredPath(f.path));
    const root = detectRootFolder(candidates.map((f) => f.path));
    report.setStrippedRootFolder(root);
    const sitePath = (path: string) => (root ? path.slice(root.length + 1) : path);

    // Without a proper entry page, publish the upload's only HTML file as index.html, whatever
    // it's called (see findLooseIndexPage).
    let renamedEntry: string | null = null;
    if (!candidates.some((f) => isIndexPage(sitePath(f.path)))) {
      renamedEntry = await findLooseIndexPage(candidates, sitePath, (entry) => zip.read(entry));
      if (!renamedEntry) {
        throw new ZipError(
          "NO_INDEX_HTML",
          "The ZIP must contain an index.html file at the top level of the website, or just one HTML page.",
        );
      }
      report.setRenamedEntryPage(sitePath(renamedEntry));
    }

    const files: SiteFile[] = [];
    // Preview images pulled out of embedded <img> tags on the entry page (see opengraph.ts).
    const extracted: SiteFile[] = [];
    for (const { path: entryPath, entry } of candidates) {
      const path = entryPath === renamedEntry ? "index.html" : sitePath(entryPath);
      const fileType = classifyFile(path);
      if (!fileType.allowed) {
        report.removeFile(path, fileType.reason);
        continue;
      }
      const raw = await zip.read(entry);
      const sink = (rule: Parameters<ReportBuilder["issue"]>[1], detail: string) =>
        report.issue(path, rule, detail);
      const ctx = { file: path, slug: options.slug };
      let body: Uint8Array = raw;

      switch (fileType.type.kind) {
        case "html":
          body = encode(
            sanitizeHtml(decode(raw), ctx, sink, {
              openGraphUrl: isIndexPage(path) ? options.pageUrl : undefined,
              openGraphDescription: options.ogDescription,
              onExtractedImage: (image) => extracted.push(image),
            }),
          );
          break;
        case "css":
          body = encode(sanitizeStylesheet(decode(raw), ctx, sink));
          break;
        case "svg": {
          const problem = checkSvg(decode(raw));
          if (problem) {
            report.removeFile(path, problem);
            continue;
          }
          break;
        }
        case "static":
          break;
      }
      files.push({ path, body, contentType: fileType.type.contentType });
    }

    for (const image of extracted) {
      if (!files.some((f) => f.path === image.path)) files.push(image);
    }
    return {
      files,
      totalSize: files.reduce((sum, f) => sum + f.body.byteLength, 0),
      report: report.build(),
    };
  } finally {
    zip.close();
  }
}

/** True when the start of a file reads like an HTML document (used for files without .html). */
export function looksLikeHtml(bytes: Uint8Array): boolean {
  const start = decode(bytes.subarray(0, 2048));
  return /<(!doctype\s+html|html|head|body)[\s>]/i.test(start);
}

/**
 * The ZIP entry to publish as index.html when the site has no index.html / index.htm:
 * - the upload's only .html / .htm file, whatever it's called, if it sits at the top level;
 * - otherwise, with no .html / .htm files at all, a top-level file named "index" (any letter case,
 *   no extension) that looks like HTML.
 * Returns null if there's no such file. Renaming is safe because no other page links to it.
 */
async function findLooseIndexPage(
  candidates: readonly RawEntry[],
  sitePath: (path: string) => string,
  read: (entry: RawEntry["entry"]) => Promise<Uint8Array>,
): Promise<string | null> {
  const pages = candidates.filter((f) => {
    const type = classifyFile(sitePath(f.path));
    return type.allowed && type.type.kind === "html";
  });
  const topLevel = (f: RawEntry) => !sitePath(f.path).includes("/");
  if (pages.length === 1) return topLevel(pages[0]!) ? pages[0]!.path : null;
  if (pages.length > 1) return null;
  const bare = candidates.filter((f) => /^index$/i.test(sitePath(f.path)));
  if (bare.length !== 1 || !looksLikeHtml(await read(bare[0]!.entry))) return null;
  return bare[0]!.path;
}

/**
 * Publishes a single uploaded HTML file as the site's index.html, with the same sanitizing as
 * pages inside a ZIP. Images must be embedded (data: URIs); external ones are removed as usual.
 */
export function processHtml(data: Uint8Array, options: ProcessOptions): ProcessedSite {
  const limits = options.limits ?? DEFAULT_ZIP_LIMITS;
  if (data.byteLength > limits.maxExpandedBytes) {
    throw new ZipError("EXPANDED_TOO_LARGE", "The HTML file is too large.");
  }
  // Binary files (images, PDFs, …) contain NUL bytes; real HTML never does.
  if (data.byteLength === 0 || data.subarray(0, 8192).includes(0)) {
    throw new ZipError("NOT_HTML", "That file is not an HTML page.");
  }
  const report = new ReportBuilder();
  const extracted: SiteFile[] = [];
  const html = sanitizeHtml(
    decode(data),
    { file: "index.html", slug: options.slug },
    (rule, detail) => report.issue("index.html", rule, detail),
    {
      openGraphUrl: options.pageUrl,
      openGraphDescription: options.ogDescription,
      onExtractedImage: (image) => extracted.push(image),
    },
  );
  const files: SiteFile[] = [
    { path: "index.html", body: encode(html), contentType: "text/html; charset=utf-8" },
  ];
  files.push(...extracted);
  return {
    files,
    totalSize: files.reduce((sum, f) => sum + f.body.byteLength, 0),
    report: report.build(),
  };
}

/** ZIP files start with a local file header ("PK\x03\x04"), or "PK\x05\x06" when empty. */
export function isZip(bytes: Uint8Array): boolean {
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder("utf-8").decode(bytes);
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
