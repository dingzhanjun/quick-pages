/**
 * Security headers sent on every response from pages.levrallc.com.
 * Hosted pages must never run JavaScript or submit forms; this is the browser-side
 * layer of that rule (the ZIP sanitizer and manual approval are the other two).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "media-src 'self'",
  "frame-src https://www.youtube-nocookie.com https://www.youtube.com https://www.google.com",
  "script-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join("; ");

export function withSecurityHeaders(headers: Headers = new Headers()): Headers {
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return headers;
}
