import { DEFAULT_ZIP_LIMITS, type ZipLimits } from "@quick-page/zip";

/**
 * Limits for uploaded ZIPs. The product limit is 50 MB per ZIP; it also keeps uploads well under
 * the 100 MB request-body cap of Cloudflare's proxy in front of the app.
 */
export const UPLOAD_LIMITS: ZipLimits = {
  ...DEFAULT_ZIP_LIMITS,
  maxCompressedBytes: 50 * 1024 * 1024,
};
