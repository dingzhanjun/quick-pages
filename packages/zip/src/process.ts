import { classifyFile } from "./content-types";
import { sanitizeStylesheet } from "./css";
import { ZipError } from "./errors";
import { sanitizeHtml } from "./html";
import { DEFAULT_ZIP_LIMITS, type ZipLimits } from "./limits";
import { detectRootFolder, isIgnoredPath } from "./paths";
import { openZip } from "./read-zip";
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

    if (!candidates.some((f) => sitePath(f.path) === "index.html")) {
      throw new ZipError(
        "NO_INDEX_HTML",
        "The ZIP must contain an index.html file at the top level of the website.",
      );
    }

    const files: SiteFile[] = [];
    for (const { path: entryPath, entry } of candidates) {
      const path = sitePath(entryPath);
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
          body = encode(sanitizeHtml(decode(raw), ctx, sink));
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

    return {
      files,
      totalSize: files.reduce((sum, f) => sum + f.body.byteLength, 0),
      report: report.build(),
    };
  } finally {
    zip.close();
  }
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder("utf-8").decode(bytes);
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
