import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { captcha, customSession } from "better-auth/plugins";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { isPlatformAdmin } from "./admins";
import { sendEmail } from "./email";
import { env } from "./env";

const config = env();
const secure = config.APP_URL.startsWith("https://");

// Hosted pages (pages.levrallc.com) are same-site with the app, so session cookies use the
// __Host- prefix: browsers then refuse any attempt by a sibling subdomain to set or overwrite
// them. Better Auth only knows __Secure-, so we name the cookies ourselves.
const AUTH_COOKIES = [
  "session_token",
  "session_data",
  "account_data",
  "dont_remember",
  "oauth_state",
];
export const COOKIE_PREFIX = secure ? "__Host-qp" : "qp";

export const auth = betterAuth({
  appName: "quick-page",
  baseURL: config.APP_URL,
  secret: config.BETTER_AUTH_SECRET,
  trustedOrigins: [config.APP_URL],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  user: {
    additionalFields: {
      // input: false — users can never set this through sign-up or update-user.
      isAdmin: { type: "boolean", defaultValue: false, input: false },
      suspendedAt: { type: "date", required: false, input: false },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 10,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your quick-page password",
        text: `Hi ${user.name},\n\nSomeone asked to reset the password for your quick-page account. If it wasn't you, ignore this email.`,
        action: { label: "Reset password", url },
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Confirm your email for quick-page",
        text: `Hi ${user.name},\n\nConfirm your email address to finish creating your quick-page account.`,
        action: { label: "Confirm email", url },
      });
    },
  },
  socialProviders:
    config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: config.GOOGLE_CLIENT_ID, clientSecret: config.GOOGLE_CLIENT_SECRET } }
      : {},
  rateLimit: { enabled: true, window: 60, max: 60 },
  databaseHooks: {
    session: {
      create: {
        // Suspended accounts can't start new sessions (existing ones are revoked on suspension).
        before: async (session) => {
          const [owner] = await db
            .select({ suspendedAt: schema.user.suspendedAt })
            .from(schema.user)
            .where(eq(schema.user.id, session.userId));
          if (owner?.suspendedAt) {
            throw new APIError("FORBIDDEN", { message: "This account has been suspended." });
          }
        },
      },
    },
  },
  advanced: {
    // Behind Cloudflare every request comes from a Cloudflare IP; rate limits must key on the real
    // visitor. Only Cloudflare's header is trusted (Cloudflare overwrites it). That's safe because
    // the app is reachable only through the Cloudflare Tunnel (no published ports; see DEPLOY.md).
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    useSecureCookies: false, // the Secure attribute is set below together with __Host-
    defaultCookieAttributes: { secure, httpOnly: true, sameSite: "lax", path: "/" },
    cookies: Object.fromEntries(
      AUTH_COOKIES.map((name) => [name, { name: `${COOKIE_PREFIX}.${name}` }]),
    ),
  },
  plugins: [
    // Optional bot check on sign-up, sign-in and password reset (Cloudflare Turnstile).
    ...(config.TURNSTILE_SECRET_KEY
      ? [captcha({ provider: "cloudflare-turnstile", secretKey: config.TURNSTILE_SECRET_KEY })]
      : []),
    // Effective admin status (ADMIN_EMAILS or the is_admin flag; see lib/admins.ts), so every
    // session.user.isAdmin check uses the same rule.
    customSession(async ({ user, session }) => {
      // `isAdmin` is one of our additionalFields: present at runtime, but not in this plugin's type.
      const stored = user as typeof user & { isAdmin: boolean };
      return { user: { ...user, isAdmin: isPlatformAdmin(stored) }, session };
    }),
    nextCookies(), // must be last
  ],
});

export const SESSION_COOKIE = `${COOKIE_PREFIX}.session_token`;
export type Session = typeof auth.$Infer.Session;
export const googleEnabled = Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET);
