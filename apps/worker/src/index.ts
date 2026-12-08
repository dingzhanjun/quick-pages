import { withSecurityHeaders } from "./headers";

export default {
  // Phase 1 stub: page serving (KV lookup, R2 streaming, password gate) lands in Phase 5.
  async fetch(): Promise<Response> {
    const headers = withSecurityHeaders(
      new Headers({ "Content-Type": "text/plain; charset=utf-8" }),
    );
    return new Response("Page not found", { status: 404, headers });
  },
} satisfies ExportedHandler<Env>;
