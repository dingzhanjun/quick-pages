import { relations } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

export const pageStatus = pgEnum("page_status", ["pending", "live", "expired", "taken_down"]);

export const pageLifetime = pgEnum("page_lifetime", ["24h", "7d", "30d", "forever"]);

export const deployStatus = pgEnum("deploy_status", [
  "uploading",
  "processing",
  "failed",
  "pending_review",
  "approved",
  "rejected",
  "superseded",
]);

/**
 * A published (or to-be-published) page at go.levrapage.com/<slug>/.
 * `liveDeployId` is the approved version being served; `pendingDeployId` is a newer upload
 * awaiting review. Workers KV mirrors only the live deploy.
 */
export const pages = pgTable(
  "pages",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    slug: text().notNull(),
    // Required on upload; shown on the dashboard and to the reviewer. Rules: src/lib/page-input.ts.
    description: text().notNull(),
    // Optional text for link previews (og:description), chosen on the upload form. Null: the
    // page's own og:description, if any. Rules: src/lib/page-input.ts.
    ogDescription: text(),
    status: pageStatus().notNull().default("pending"),
    liveDeployId: uuid(),
    pendingDeployId: uuid(),
    passwordHash: text(),
    // Bumped on every password change so previously issued access cookies stop working.
    passwordVersion: integer().notNull().default(0),
    lifetime: pageLifetime().notNull(),
    // Set when a deploy is approved; null for "forever" or before first approval.
    expiresAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("pages_slug_idx").on(t.slug), index("pages_owner_idx").on(t.ownerId)],
);

/**
 * One uploaded ZIP for a page. Files live in R2 under `storagePrefix` (`sites/<pageId>/<deployId>/`,
 * keyed by page id so slug renames don't move files); the original upload is kept at
 * `uploads/<pageId>/<deployId>` (the ZIP or single HTML file as uploaded).
 */
export const deploys = pgTable(
  "deploys",
  {
    id: uuid().primaryKey().defaultRandom(),
    pageId: uuid()
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    // The address these files were built for (rewritten paths contain it). Differs from
    // pages.slug while a rename waits for approval; approving the deploy applies the rename.
    slug: text().notNull(),
    originalFilename: text().notNull(),
    storagePrefix: text().notNull(),
    fileCount: integer(),
    totalSize: bigint({ mode: "number" }),
    // What the sanitizer removed or rewrote; shown to the owner and the reviewer.
    sanitizerReport: jsonb(),
    status: deployStatus().notNull().default("uploading"),
    // Why processing failed; safe to show to the owner.
    failureReason: text(),
    reviewNote: text(),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deploys_page_idx").on(t.pageId), index("deploys_status_idx").on(t.status)],
);

/** Abuse reports submitted from the "report" link on hosted pages. */
export const reports = pgTable(
  "reports",
  {
    id: uuid().primaryKey().defaultRandom(),
    pageId: uuid()
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    reason: text().notNull(),
    reporterEmail: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reports_page_idx").on(t.pageId)],
);

export const pagesRelations = relations(pages, ({ one, many }) => ({
  owner: one(user, { fields: [pages.ownerId], references: [user.id] }),
  deploys: many(deploys),
  reports: many(reports),
}));

export const deploysRelations = relations(deploys, ({ one }) => ({
  page: one(pages, { fields: [deploys.pageId], references: [pages.id] }),
}));

export const reportsRelations = relations(reports, ({ one }) => ({
  page: one(pages, { fields: [reports.pageId], references: [pages.id] }),
}));
