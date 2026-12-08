export type FileKind = "html" | "css" | "svg" | "static";

interface FileType {
  contentType: string;
  kind: FileKind;
}

/** Every file type a hosted page may contain. Anything else is removed at upload. */
const ALLOWED: Record<string, FileType> = {
  html: { contentType: "text/html; charset=utf-8", kind: "html" },
  htm: { contentType: "text/html; charset=utf-8", kind: "html" },
  css: { contentType: "text/css; charset=utf-8", kind: "css" },
  svg: { contentType: "image/svg+xml", kind: "svg" },
  txt: { contentType: "text/plain; charset=utf-8", kind: "static" },
  vtt: { contentType: "text/vtt; charset=utf-8", kind: "static" },
  pdf: { contentType: "application/pdf", kind: "static" },
  png: { contentType: "image/png", kind: "static" },
  jpg: { contentType: "image/jpeg", kind: "static" },
  jpeg: { contentType: "image/jpeg", kind: "static" },
  gif: { contentType: "image/gif", kind: "static" },
  webp: { contentType: "image/webp", kind: "static" },
  avif: { contentType: "image/avif", kind: "static" },
  bmp: { contentType: "image/bmp", kind: "static" },
  ico: { contentType: "image/x-icon", kind: "static" },
  woff: { contentType: "font/woff", kind: "static" },
  woff2: { contentType: "font/woff2", kind: "static" },
  ttf: { contentType: "font/ttf", kind: "static" },
  otf: { contentType: "font/otf", kind: "static" },
  eot: { contentType: "application/vnd.ms-fontobject", kind: "static" },
  mp4: { contentType: "video/mp4", kind: "static" },
  webm: { contentType: "video/webm", kind: "static" },
  mp3: { contentType: "audio/mpeg", kind: "static" },
  m4a: { contentType: "audio/mp4", kind: "static" },
  ogg: { contentType: "audio/ogg", kind: "static" },
  wav: { contentType: "audio/wav", kind: "static" },
};

const SCRIPT_EXTENSIONS = new Set(["js", "mjs", "cjs", "jsx", "ts", "tsx", "wasm"]);

export type FileTypeResult = { allowed: true; type: FileType } | { allowed: false; reason: string };

export function classifyFile(path: string): FileTypeResult {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  const type = ALLOWED[ext];
  if (type) return { allowed: true, type };
  if (SCRIPT_EXTENSIONS.has(ext)) {
    return { allowed: false, reason: "JavaScript and WebAssembly files are not allowed" };
  }
  return {
    allowed: false,
    reason: ext ? `.${ext} files are not allowed` : "files without an extension are not allowed",
  };
}
