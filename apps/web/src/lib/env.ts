import "server-only";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const isBuild = process.env.NEXT_PHASE === "phase-production-build";

// `next build` loads server modules but never serves requests, so secrets aren't needed (and must
// not be baked into images). These inert placeholders only exist during the build.
const BUILD_PLACEHOLDERS: Record<string, string> = {
  DATABASE_URL: "postgres://build:build@localhost:5432/build",
  BETTER_AUTH_SECRET: "build-placeholder-".padEnd(48, "x"),
  INTERNAL_API_SECRET: "build-placeholder-".padEnd(48, "x"),
  PAGE_SIGNING_SECRET: "build-placeholder-".padEnd(48, "x"),
};

const isProductionRuntime =
  process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";

// Cloudflare's documented Turnstile test keys: always pass, for local development only.
const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

const schema = z.object({
  APP_URL: z.url().default("http://localhost:3100"),
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  // Brevo transactional email. Without a key, emails are printed to the server log (development only).
  BREVO_API_KEY: isProductionRuntime ? z.string().min(1) : z.string().optional(),
  EMAIL_FROM: z.string().default("quick-page <no-reply@levrallc.com>"),
  // Public origin of published pages (apps/worker): https://pages.levrallc.com in production.
  PAGES_URL: z.url().default("http://localhost:8787"),
  // apps/worker's internal storage API; the secret must match the Worker's INTERNAL_API_SECRET.
  WORKER_URL: z.url().default("http://localhost:8787"),
  INTERNAL_API_SECRET: z.string().min(32, "INTERNAL_API_SECRET must be at least 32 characters"),
  // Signs page passwords and preview links; must match apps/worker's PAGE_SIGNING_SECRET.
  PAGE_SIGNING_SECRET: z.string().min(32, "PAGE_SIGNING_SECRET must be at least 32 characters"),
  // Uploaded ZIPs wait here until the processing job picks them up.
  UPLOAD_DIR: z.string().default(join(tmpdir(), "quick-page-uploads")),
  // Per-user limits (admins are exempt).
  MAX_PAGES_PER_USER: z.coerce.number().int().positive().default(3),
  MAX_UPLOADS_PER_HOUR: z.coerce.number().int().positive().default(10),
  TURNSTILE_SITE_KEY: isProductionRuntime
    ? z.string().min(1)
    : z.string().default(TURNSTILE_TEST_SITE_KEY),
  TURNSTILE_SECRET_KEY: isProductionRuntime
    ? z.string().min(1)
    : z.string().default(TURNSTILE_TEST_SECRET),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated server environment. Throws with a readable message on misconfiguration. */
export function env(): Env {
  if (!cached) {
    // Treat `KEY=` lines in .env as unset so defaults apply.
    const set = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
    const values = isBuild ? { ...BUILD_PLACEHOLDERS, ...set } : set;
    const result = schema.safeParse(values);
    if (!result.success) {
      throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
    }
    cached = result.data;
  }
  return cached;
}
