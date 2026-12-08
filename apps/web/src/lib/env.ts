import "server-only";
import { z } from "zod";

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
  // Without a key, emails are printed to the server log (development only).
  RESEND_API_KEY: isProductionRuntime ? z.string().min(1) : z.string().optional(),
  EMAIL_FROM: z.string().default("quick-page <no-reply@levrallc.com>"),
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
    const values = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
    const result = schema.safeParse(values);
    if (!result.success) {
      throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
    }
    cached = result.data;
  }
  return cached;
}
