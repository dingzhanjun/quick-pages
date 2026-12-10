import { z } from "zod";

export const DESCRIPTION_MIN_LENGTH = 10;
export const DESCRIPTION_MAX_LENGTH = 500;

/** The page description required on the upload form. Shared by the form and the API. */
export const pageDescriptionSchema = z
  .string({ error: "Description is required" })
  .trim()
  .min(DESCRIPTION_MIN_LENGTH, `Description must be at least ${DESCRIPTION_MIN_LENGTH} characters`)
  .max(DESCRIPTION_MAX_LENGTH, `Description must be at most ${DESCRIPTION_MAX_LENGTH} characters`);

export const OG_DESCRIPTION_MAX_LENGTH = 300;

/**
 * Optional text for link previews (og:description). Blank means "none" (null). Line breaks and
 * runs of spaces become single spaces: it ends up in a one-line <meta> tag.
 */
export const ogDescriptionSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .max(
        OG_DESCRIPTION_MAX_LENGTH,
        `Keep the description under ${OG_DESCRIPTION_MAX_LENGTH} characters`,
      ),
  )
  .nullish()
  .transform((v) => v || null);

export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 60;

/** Slugs that would be confusing or misleading as page addresses. */
export const RESERVED_SLUGS = new Set([
  "about",
  "abuse",
  "account",
  "admin",
  "api",
  "app",
  "assets",
  "billing",
  "blog",
  "contact",
  "css",
  "dashboard",
  "docs",
  "help",
  "home",
  "images",
  "img",
  "index",
  "js",
  "legal",
  "levra",
  "levrallc",
  "levrapage",
  "login",
  "logout",
  "news",
  "official",
  "pages",
  "password",
  "privacy",
  "quick-page",
  "quickpage",
  "report",
  "security",
  "settings",
  "signin",
  "signup",
  "static",
  "status",
  "support",
  "terms",
  "verify",
  "www",
]);

/** The page address part in go.levrapage.com/<slug>/. */
export const slugSchema = z
  .string({ error: "Choose an address for your page" })
  .trim()
  .toLowerCase()
  .min(SLUG_MIN_LENGTH, `The address must be at least ${SLUG_MIN_LENGTH} characters`)
  .max(SLUG_MAX_LENGTH, `The address must be at most ${SLUG_MAX_LENGTH} characters`)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use lowercase letters, numbers and single hyphens (e.g. travel-to-japan)",
  )
  .refine(
    (slug) => !RESERVED_SLUGS.has(slug),
    "That address is reserved. Please choose another one",
  );

export const PAGE_LIFETIMES = ["24h", "7d", "30d", "forever"] as const;
export type PageLifetime = (typeof PAGE_LIFETIMES)[number];

export const LIFETIME_LABELS: Record<PageLifetime, string> = {
  "24h": "24 hours",
  "7d": "7 days",
  "30d": "30 days",
  forever: "Until I delete it",
};

export const lifetimeSchema = z.enum(PAGE_LIFETIMES, {
  error: "Choose how long the page stays online",
});

/** Text fields of the upload form (the ZIP file is validated separately). */
export const newPageSchema = z.object({
  slug: slugSchema,
  description: pageDescriptionSchema,
  ogDescription: ogDescriptionSchema,
  lifetime: lifetimeSchema,
});

export const PAGE_PASSWORD_MIN_LENGTH = 6;
export const PAGE_PASSWORD_MAX_LENGTH = 128;

/** Password visitors must enter to view a protected page. */
export const pagePasswordSchema = z
  .string({ error: "Enter a password" })
  .min(PAGE_PASSWORD_MIN_LENGTH, `Use at least ${PAGE_PASSWORD_MIN_LENGTH} characters`)
  .max(PAGE_PASSWORD_MAX_LENGTH, `Use at most ${PAGE_PASSWORD_MAX_LENGTH} characters`);
