import "server-only";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { processZip, ZipError } from "@quick-page/zip";
import { db } from "@/db";
import { deploys, user } from "@/db/schema";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { deletePrefix, originalZipKey, putObject } from "@/lib/storage";
import { UPLOAD_LIMITS } from "@/lib/upload-limits";

const UPLOAD_CONCURRENCY = 8;

export function uploadPath(deployId: string): string {
  return join(env().UPLOAD_DIR, `${deployId}.zip`);
}

/**
 * Turns an uploaded ZIP into stored, sanitized site files and puts the deploy in the review queue.
 * Rejected ZIPs fail immediately with a message for the owner; infrastructure errors are thrown
 * so pg-boss retries, and `isLastAttempt` marks the deploy failed instead.
 */
export async function processDeploy(deployId: string, isLastAttempt: boolean): Promise<void> {
  const row = await db.query.deploys.findFirst({
    where: eq(deploys.id, deployId),
    with: { page: true },
  });
  if (!row || row.status !== "processing") return; // already handled (or deleted)
  const { page } = row;
  const zipPath = uploadPath(deployId);

  try {
    let zip: Buffer;
    try {
      zip = await readFile(zipPath);
    } catch {
      await markFailed(
        deployId,
        "The uploaded file was lost before it could be processed. Please upload it again.",
      );
      return;
    }

    let site;
    try {
      site = await processZip(zip, { slug: page.slug, limits: UPLOAD_LIMITS });
    } catch (error) {
      if (!(error instanceof ZipError)) throw error;
      await markFailed(deployId, error.message);
      await rm(zipPath, { force: true });
      return;
    }

    await putObject(originalZipKey(page.id, deployId), zip, "application/zip");
    await forEachConcurrently(site.files, UPLOAD_CONCURRENCY, (file) =>
      putObject(`${row.storagePrefix}${file.path}`, file.body, file.contentType),
    );

    await db
      .update(deploys)
      .set({
        status: "pending_review",
        fileCount: site.files.length,
        totalSize: site.totalSize,
        sanitizerReport: site.report,
      })
      .where(eq(deploys.id, deployId));
    await rm(zipPath, { force: true });
    await notifyAdmins(page.slug, page.description);
  } catch (error) {
    if (!isLastAttempt) throw error;
    console.error(`[jobs] deploy ${deployId} failed permanently`, error);
    await markFailed(
      deployId,
      "Something went wrong while publishing your files. Please try uploading again.",
    );
    await deletePrefix(row.storagePrefix).catch(() => {});
    await rm(zipPath, { force: true });
  }
}

async function markFailed(deployId: string, reason: string): Promise<void> {
  await db
    .update(deploys)
    .set({ status: "failed", failureReason: reason })
    .where(eq(deploys.id, deployId));
}

async function notifyAdmins(slug: string, description: string): Promise<void> {
  try {
    const admins = await db.select({ email: user.email }).from(user).where(eq(user.isAdmin, true));
    for (const admin of admins) {
      await sendEmail({
        to: admin.email,
        subject: `Page waiting for review: ${slug}`,
        text: `A page is waiting for your review.\n\nAddress: ${slug}\nDescription: ${description}`,
        action: { label: "Open review queue", url: new URL("/admin", env().APP_URL).toString() },
      });
    }
  } catch (error) {
    // The page is safely in the queue; a missed notification must not fail the job.
    console.error("[jobs] failed to notify admins", error);
  }
}

async function forEachConcurrently<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
