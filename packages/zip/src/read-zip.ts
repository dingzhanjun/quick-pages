import yauzl, { type Entry, type ZipFile } from "yauzl";
import { ZipError } from "./errors";
import type { ZipLimits } from "./limits";
import { normalizeEntryPath } from "./paths";

export interface RawEntry {
  path: string;
  entry: Entry;
}

export interface OpenedZip {
  /** File entries (directories excluded), already path-validated. */
  files: RawEntry[];
  read(entry: Entry): Promise<Buffer>;
  close(): void;
}

// Ratios are only meaningful for big entries: a small file of spaces compresses 1000:1.
const RATIO_CHECK_MIN_BYTES = 1024 * 1024;
const UTF8_FLAG = 0x800;
const S_IFMT = 0o170000;
const S_IFLNK = 0o120000;

/**
 * Opens a ZIP and validates its central directory before any data is decompressed: entry count,
 * declared sizes, compression ratios, paths, symlinks and encryption.
 */
export async function openZip(data: Uint8Array, limits: ZipLimits): Promise<OpenedZip> {
  if (data.byteLength > limits.maxCompressedBytes) {
    throw new ZipError(
      "ZIP_TOO_LARGE",
      `The ZIP file is larger than ${formatBytes(limits.maxCompressedBytes)}.`,
    );
  }
  const zip = await new Promise<ZipFile>((resolve, reject) => {
    // decodeStrings: false so we decode and validate names ourselves with clear errors.
    yauzl.fromBuffer(
      Buffer.from(data.buffer, data.byteOffset, data.byteLength),
      { lazyEntries: true, decodeStrings: false, validateEntrySizes: true },
      (err, zipfile) => (err || !zipfile ? reject(notAZip()) : resolve(zipfile)),
    );
  });

  try {
    // Cheap early exit before walking the directory; entries include folders, hence the slack.
    if (zip.entryCount > limits.maxFileCount * 2) throw tooManyFiles(limits);
    const files = await listEntries(zip, limits);
    return {
      files,
      read: (entry) => readEntry(zip, entry),
      close: () => zip.close(),
    };
  } catch (err) {
    zip.close();
    throw err;
  }
}

function listEntries(zip: ZipFile, limits: ZipLimits): Promise<RawEntry[]> {
  return new Promise((resolve, reject) => {
    const files: RawEntry[] = [];
    const seen = new Set<string>();
    let expanded = 0;

    zip.on("error", () => reject(notAZip()));
    zip.on("end", () => resolve(files));
    zip.on("entry", (entry: Entry) => {
      try {
        const nameBytes = entry.fileName as unknown as Buffer;
        const name = new TextDecoder("utf-8", {
          fatal: (entry.generalPurposeBitFlag & UTF8_FLAG) !== 0,
        }).decode(nameBytes);
        const path = normalizeEntryPath(name);
        if (seen.has(path))
          throw new ZipError("DUPLICATE_PATH", `The ZIP contains "${path}" more than once.`);
        seen.add(path);

        const mode = (entry.externalFileAttributes >>> 16) & S_IFMT;
        if (mode === S_IFLNK)
          throw new ZipError("SYMLINK", `"${path}" is a symbolic link, which is not allowed.`);
        if (path.endsWith("/")) return zip.readEntry();
        if (entry.isEncrypted())
          throw new ZipError("ENCRYPTED", "Password-protected ZIP files are not supported.");

        if (files.length + 1 > limits.maxFileCount) throw tooManyFiles(limits);
        expanded += entry.uncompressedSize;
        if (expanded > limits.maxExpandedBytes) {
          throw new ZipError(
            "EXPANDED_TOO_LARGE",
            `The website is larger than ${formatBytes(limits.maxExpandedBytes)} when unzipped.`,
          );
        }
        if (
          entry.uncompressedSize >= RATIO_CHECK_MIN_BYTES &&
          entry.uncompressedSize > Math.max(entry.compressedSize, 1) * limits.maxCompressionRatio
        ) {
          throw new ZipError(
            "COMPRESSION_RATIO",
            `"${path}" is compressed suspiciously well and was rejected.`,
          );
        }
        files.push({ path, entry });
        zip.readEntry();
      } catch (err) {
        reject(
          err instanceof ZipError
            ? err
            : new ZipError("UNSAFE_PATH", "The ZIP contains an invalid file name."),
        );
      }
    });
    zip.readEntry();
  });
}

function readEntry(zip: ZipFile, entry: Entry): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (err, stream) => {
      if (err || !stream) return reject(notAZip());
      const chunks: Buffer[] = [];
      // validateEntrySizes makes the stream fail if the data doesn't match the declared size.
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("error", () => reject(notAZip()));
      stream.on("end", () => resolve(Buffer.concat(chunks)));
    });
  });
}

function notAZip(): ZipError {
  return new ZipError("NOT_A_ZIP", "The file is not a valid ZIP archive.");
}

function tooManyFiles(limits: ZipLimits): ZipError {
  return new ZipError("TOO_MANY_FILES", `The ZIP contains more than ${limits.maxFileCount} files.`);
}

export function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${Math.round(bytes / 1024 / 1024)} MB`
    : `${Math.round(bytes / 1024)} KB`;
}
