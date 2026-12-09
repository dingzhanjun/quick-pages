import "server-only";
import { env } from "./env";

/**
 * Server-side check of a Turnstile token, for forms outside Better Auth (which checks its own).
 * Always passes when Turnstile is turned off (no secret key configured).
 */
export async function verifyTurnstile(token: string, ip: string | null): Promise<boolean> {
  const secret = env().TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(10_000),
    });
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch {
    return false; // fail closed
  }
}
