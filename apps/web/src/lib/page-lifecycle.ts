import "server-only";
import type { PageEntry } from "@quick-page/page-access";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { deploys, pages } from "@/db/schema";
import type { PageLifetime } from "./page-input";
import { deleteObject, deletePrefix, originalUploadKey, publishPage } from "./storage";

type Page = typeof pages.$inferSelect;
type Deploy = typeof deploys.$inferSelect;

/** Deploy states that still hold a reservation on their slug and can be replaced. */
export const ACTIVE_DEPLOY_STATUSES = ["uploading", "processing", "pending_review"] as const;

const LIFETIME_MS: Record<PageLifetime, number | null> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  forever: null,
};

/** Lifetimes are counted from when the live version was approved. */
export function computeExpiresAt(lifetime: PageLifetime, approvedAt: Date): Date | null {
  const ms = LIFETIME_MS[lifetime];
  return ms === null ? null : new Date(approvedAt.getTime() + ms);
}

export function pageEntry(page: Page): PageEntry | null {
  if (!page.liveDeployId) return null;
  return {
    pageId: page.id,
    deployId: page.liveDeployId,
    expiresAt: page.expiresAt?.getTime() ?? null,
    password: page.passwordHash ? { hash: page.passwordHash, version: page.passwordVersion } : null,
  };
}

/** Pushes a live page's current settings (password, expiry) to the Worker. */
export async function syncLivePage(pageId: string): Promise<void> {
  const page = await db.query.pages.findFirst({ where: eq(pages.id, pageId) });
  const entry = page && page.status === "live" ? pageEntry(page) : null;
  if (page && entry) await publishPage(page.slug, entry);
}

/**
 * Marks the page's pending deploy (if any) as superseded and deletes its files, so a newer upload
 * or rename can take its place. The live deploy is never touched.
 */
export async function supersedePendingDeploy(page: Page): Promise<Deploy | null> {
  if (!page.pendingDeployId) return null;
  const [pending] = await db
    .update(deploys)
    .set({ status: "superseded" })
    .where(
      and(
        eq(deploys.id, page.pendingDeployId),
        inArray(deploys.status, [...ACTIVE_DEPLOY_STATUSES]),
      ),
    )
    .returning();
  if (pending) await deleteDeployFiles(pending);
  return pending ?? null;
}

/** Best effort: a leftover file costs storage, never correctness. */
export async function deleteDeployFiles(deploy: Deploy): Promise<void> {
  await deletePrefix(deploy.storagePrefix).catch((e) =>
    console.error("[storage] cleanup failed", e),
  );
  await deleteObject(originalUploadKey(deploy.pageId, deploy.id)).catch((e) =>
    console.error("[storage] cleanup failed", e),
  );
}
