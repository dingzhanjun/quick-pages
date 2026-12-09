import { posix } from "node:path";
import { ZipError } from "./errors";

const MAX_PATH_LENGTH = 512;

/**
 * Validates a ZIP entry name and returns it normalized ("a/b/c", no leading slash,
 * directories keep a trailing slash). Throws ZipError for anything that could escape the
 * site folder: absolute paths, drive letters, backslashes, `..`, NUL and control characters.
 */
export function normalizeEntryPath(name: string): string {
  const unsafe = (why: string) => new ZipError("UNSAFE_PATH", `Unsafe file path "${name}": ${why}`);
  if (name.length === 0) throw unsafe("empty name");
  if (name.length > MAX_PATH_LENGTH) throw unsafe("path is too long");
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) throw unsafe("contains control characters");
  if (name.includes("\\")) throw unsafe("contains a backslash");
  if (name.startsWith("/") || /^[a-zA-Z]:/.test(name)) throw unsafe("absolute path");
  const isDir = name.endsWith("/");
  const segments = name.split("/").filter((s, i, all) => !(isDir && i === all.length - 1));
  for (const segment of segments) {
    if (segment === "" || segment === ".") throw unsafe("empty or '.' path segment");
    if (segment === "..") throw unsafe("contains '..'");
  }
  return segments.join("/") + (isDir ? "/" : "");
}

/** OS junk and hidden files (including things like `.env` and `.git/`) are dropped silently. */
export function isIgnoredPath(path: string): boolean {
  const segments = path.split("/");
  if (segments[0] === "__MACOSX") return true;
  return segments.some((s) => s.startsWith(".") || s === "Thumbs.db" || s === "desktop.ini");
}

/**
 * If the site files all live under one top-level folder (what macOS "Compress" produces) and
 * there is no index page at the root, that folder is the site root. Returns the folder name.
 */
export function detectRootFolder(paths: readonly string[]): string | null {
  if (paths.some(isIndexPage)) return null;
  const first = paths[0]?.split("/")[0];
  if (!first) return null;
  const allInside = paths.every((p) => p.startsWith(`${first}/`));
  return allInside ? first : null;
}

/** Entry page names, in the order the Worker tries them for a folder address. */
export const INDEX_PAGES = ["index.html", "index.htm"] as const;

export function isIndexPage(path: string): boolean {
  return (INDEX_PAGES as readonly string[]).includes(path);
}

/** Resolves a relative URL path against a file's folder; null if it escapes the site root. */
export function resolveWithinSite(fromFile: string, relativePath: string): string | null {
  const resolved = posix.normalize(posix.join(posix.dirname(fromFile), relativePath));
  if (resolved === ".." || resolved.startsWith("../") || posix.isAbsolute(resolved)) return null;
  return resolved;
}
