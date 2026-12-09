import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Self-contained server for the Docker image (see /Dockerfile). Traced from the monorepo root
  // so workspace packages are included.
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  // Workspace packages are consumed as TypeScript source.
  transpilePackages: ["@quick-page/zip", "@quick-page/page-access"],
  partialPrefetching: true,
  // www.levrallc.com reaches the app through the same Cloudflare Tunnel; send it to the apex.
  async redirects() {
    return [
      // The old "Suspended accounts" page now lives under Accounts.
      {
        source: "/admin/users",
        destination: "/admin/accounts?status=suspended",
        permanent: true,
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.levrallc.com" }],
        destination: "https://levrallc.com/:path*",
        permanent: true,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
