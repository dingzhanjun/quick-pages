import { withSecurityHeaders } from "./headers";
import { handleInternal, INTERNAL_PREFIX } from "./internal";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith(INTERNAL_PREFIX)) {
      const response = await handleInternal(request, env);
      if (response) return response;
    }
    // Page serving (KV lookup, R2 streaming, password gate) lands in Phase 5.
    return notFound();
  },
} satisfies ExportedHandler<Env>;

function notFound(): Response {
  const headers = withSecurityHeaders(new Headers({ "Content-Type": "text/plain; charset=utf-8" }));
  return new Response("Page not found", { status: 404, headers });
}
