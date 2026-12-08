import { handleInternal, INTERNAL_PREFIX } from "./internal";
import { notFound, serve } from "./serve";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith(INTERNAL_PREFIX)) {
      // Unauthorized internal calls look exactly like a missing page.
      return (await handleInternal(request, env)) ?? notFound();
    }
    return serve(request, env);
  },
} satisfies ExportedHandler<Env>;
