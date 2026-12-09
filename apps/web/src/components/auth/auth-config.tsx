import { connection } from "next/server";
import type { ReactNode } from "react";
import { googleEnabled } from "@/lib/auth";
import { env } from "@/lib/env";

export interface AuthConfig {
  /** Null when Turnstile is turned off. */
  turnstileSiteKey: string | null;
  googleEnabled: boolean;
}

/** Reads auth settings at request time (not baked in at build) and passes them to a form. */
export async function WithAuthConfig({
  children,
}: {
  children: (config: AuthConfig) => ReactNode;
}) {
  await connection();
  return children({ turnstileSiteKey: env().TURNSTILE_SITE_KEY ?? null, googleEnabled });
}
