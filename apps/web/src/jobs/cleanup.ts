import "server-only";
import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { deploys, pages, user, verification } from "@/db/schema";
import { env } from "@/lib/env";
import { deleteDeployFiles, supersedePendingDeploy } from "@/lib/page-lifecycle";
import { unpublishPage } from "@/lib/storage";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const REJECTED_FILES_TTL_MS = 30 * DAY;
export const STUCK_PROCESSING_MS = 6 * HOUR;
export const UNVERIFIED_ACCOUNT_TTL_MS = 7 * DAY;

export interface CleanupSummary {
  expiredPages: number;
  rejectedDeploysCleaned: number;
  stuckDeploysFailed: number;
  tempFilesRemoved: number;
  unverifiedUsersRemoved: number;
}

/**
 * Housekeeping, run hourly by pg-boss. Each step is idempotent and independent: one failing
 * step is logged and the others still run.
 */
export async function runCleanup(now = new Date()): Promise<CleanupSummary> {
  const summary: CleanupSummary = {
    expiredPages: 0,
    rejectedDeploysCleaned: 0,
    stuckDeploysFailed: 0,
    tempFilesRemoved: 0,
    unverifiedUsersRemoved: 0,
  };
  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (error) {
      console.error(`[cleanup] ${name} failed`, error);
    }
  };

  await step("expire pages", async () => {
    summary.expiredPages = await expirePages(now);
  });
  await step("rejected deploys", async () => {
    summary.rejectedDeploysCleaned = await cleanRejectedDeploys(now);
  });
  await step("stuck deploys", async () => {
    summary.stuckDeploysFailed = await failStuckDeploys(now);
  });
  await step("temp files", async () => {
    summary.tempFilesRemoved = await removeStaleTempFiles(now);
  });
  await step("unverified users", async () => {
    summary.unverifiedUsersRemoved = await removeUnverifiedUsers(now);
  });
  console.info("[cleanup]", JSON.stringify(summary));
  return summary;
}

/** Takes expired pages offline and deletes their files. Owners can upload a new version later. */
async function expirePages(now: Date): Promise<number> {
  const expired = await db.query.pages.findMany({
    where: and(eq(pages.status, "live"), isNotNull(pages.expiresAt), lt(pages.expiresAt, now)),
  });
  for (const page of expired) {
    await unpublishPage(page.slug);
    await supersedePendingDeploy(page);
    await db
      .update(pages)
      .set({ status: "expired", liveDeployId: null, pendingDeployId: null })
      .where(eq(pages.id, page.id));
    if (page.liveDeployId) {
      const [live] = await db
        .update(deploys)
        .set({ status: "superseded" })
        .where(eq(deploys.id, page.liveDeployId))
        .returning();
      if (live) await deleteDeployFiles(live);
    }
  }
  return expired.length;
}

/** Rejected versions stay previewable for a while so owners can see what to fix. */
async function cleanRejectedDeploys(now: Date): Promise<number> {
  const old = await db
    .update(deploys)
    .set({ status: "superseded" })
    .where(
      and(
        eq(deploys.status, "rejected"),
        lt(deploys.reviewedAt, new Date(now.getTime() - REJECTED_FILES_TTL_MS)),
      ),
    )
    .returning();
  for (const deploy of old) await deleteDeployFiles(deploy);
  return old.length;
}

/** Uploads whose job vanished (server restart mid-job, exhausted retries without cleanup). */
async function failStuckDeploys(now: Date): Promise<number> {
  const stuck = await db
    .update(deploys)
    .set({
      status: "failed",
      failureReason: "Processing took too long. Please upload the file again.",
    })
    .where(
      and(
        inArray(deploys.status, ["uploading", "processing"]),
        lt(deploys.createdAt, new Date(now.getTime() - STUCK_PROCESSING_MS)),
      ),
    )
    .returning();
  for (const deploy of stuck) await deleteDeployFiles(deploy);
  return stuck.length;
}

/** Uploads waiting in UPLOAD_DIR are normally deleted by the job; sweep anything left behind. */
async function removeStaleTempFiles(now: Date): Promise<number> {
  const dir = env().UPLOAD_DIR;
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return 0; // nothing uploaded yet
  }
  let removed = 0;
  for (const name of names) {
    if (!name.endsWith(".upload")) continue;
    const path = join(dir, name);
    const info = await stat(path).catch(() => null);
    if (info && now.getTime() - info.mtimeMs > STUCK_PROCESSING_MS) {
      await rm(path, { force: true });
      removed++;
    }
  }
  return removed;
}

/**
 * Accounts that never confirmed their email can't sign in or own pages; removing them frees the
 * address for its real owner. Expired verification tokens go too.
 */
async function removeUnverifiedUsers(now: Date): Promise<number> {
  const removed = await db
    .delete(user)
    .where(
      and(
        eq(user.emailVerified, false),
        lt(user.createdAt, new Date(now.getTime() - UNVERIFIED_ACCOUNT_TTL_MS)),
        sql`not exists (select 1 from ${pages} where ${pages.ownerId} = ${user.id})`,
      ),
    )
    .returning({ id: user.id });
  await db.delete(verification).where(lt(verification.expiresAt, now));
  return removed.length;
}
