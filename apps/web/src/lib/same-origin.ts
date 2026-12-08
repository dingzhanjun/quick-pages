const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF guard for state-changing requests. pages.levrallc.com is same-site with the app, so
 * SameSite cookies alone don't stop a hosted page from sending requests here; only an exact
 * Origin match with the app does. Requests without Origin fall back to Fetch Metadata.
 */
export function isAllowedRequestOrigin(request: Request, appOrigin: string): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
  const origin = request.headers.get("origin");
  if (origin !== null) return origin === appOrigin;
  return request.headers.get("sec-fetch-site") === "same-origin";
}
