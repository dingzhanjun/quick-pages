/** Resource limits applied while inspecting and extracting an uploaded ZIP. */
export interface ZipLimits {
  /** Maximum size of the uploaded ZIP file, in bytes. */
  maxCompressedBytes: number;
  /** Maximum total size of all extracted files, in bytes. */
  maxExpandedBytes: number;
  /** Maximum number of files in the archive (directories excluded). */
  maxFileCount: number;
  /** Maximum expanded/compressed ratio for any single entry (ZIP-bomb guard). */
  maxCompressionRatio: number;
}

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxCompressedBytes: 100 * 1024 * 1024,
  maxExpandedBytes: 100 * 1024 * 1024,
  maxFileCount: 2000,
  maxCompressionRatio: 100,
};
