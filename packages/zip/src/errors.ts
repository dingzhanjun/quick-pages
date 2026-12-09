export type ZipErrorCode =
  | "NOT_A_ZIP"
  | "ZIP_TOO_LARGE"
  | "TOO_MANY_FILES"
  | "EXPANDED_TOO_LARGE"
  | "COMPRESSION_RATIO"
  | "UNSAFE_PATH"
  | "SYMLINK"
  | "ENCRYPTED"
  | "DUPLICATE_PATH"
  | "NO_INDEX_HTML"
  | "NOT_HTML";

/** A ZIP that must be rejected as a whole. `message` is safe to show to the uploader. */
export class ZipError extends Error {
  constructor(
    readonly code: ZipErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ZipError";
  }
}
