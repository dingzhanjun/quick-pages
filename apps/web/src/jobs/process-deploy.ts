import "server-only";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import { isZip, processHtml, processZip, ZipError } from "@quick-page/zip";
import { db } from "@/db";
import { deploys } from "@/db/schema";
import { listAdmins } from "@/lib/admins";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { deleteDeployFiles } from "@/lib/page-lifecycle";
import { originalUploadKey, putObject } from "@/lib/storage";
import { UPLOAD_LIMITS } from "@/lib/upload-limits";

const UPLOAD_CONCURRENCY = 8;

export function uploadPath(deployId: string): string {
  return join(env().UPLOAD_DIR, `${deployId}.upload`);
}

/**
 * Turns an upload (a ZIP, or a single HTML file) into stored, sanitized site files and puts the deploy in the review queue.
 * Rejected uploads fail immediately with a message for the owner; infrastructure errors are thrown
 * so pg-boss retries, and `isLastAttempt` marks the deploy failed instead.
 */
export async function processDeploy(deployId: string, isLastAttempt: boolean): Promise<void> {
  const row = await db.query.deploys.findFirst({
    where: eq(deploys.id, deployId),
    with: { page: true },
  });
  if (!row || row.status !== "processing") return; // already handled (or deleted)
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
      const options = {
        slug: row.slug,
        limits: UPLOAD_LIMITS,
        // Public address, for the entry page's Open Graph tags (link previews).
        pageUrl: `${env().PAGES_URL}/${row.slug}/`,
        // The owner's link-preview title, if they set one; otherwise derived from the page.
        ogTitle: row.page.ogTitle ?? undefined,
      };
      // A ZIP of a whole site, or a single HTML file published as index.html.
      site = isZip(zip) ? await processZip(zip, options) : processHtml(zip, options);
    } catch (error) {
      if (!(error instanceof ZipError)) throw error;
      await markFailed(deployId, error.message);
      await rm(zipPath, { force: true });
      return;
    }

    await putObject(
      originalUploadKey(row.pageId, deployId),
      zip,
      isZip(zip) ? "application/zip" : "text/html; charset=utf-8",
    );
    await forEachConcurrently(site.files, UPLOAD_CONCURRENCY, (file) =>
      putObject(`${row.storagePrefix}${file.path}`, file.body, file.contentType),
    );

    const updated = await db
      .update(deploys)
      .set({
        status: "pending_review",
        fileCount: site.files.length,
        totalSize: site.totalSize,
        sanitizerReport: site.report,
      })
      .where(and(eq(deploys.id, deployId), eq(deploys.status, "processing")))
      .returning({ id: deploys.id });
    await rm(zipPath, { force: true });
    if (updated.length === 0) {
      // Replaced by a newer upload (or the page was deleted) while we were working.
      await deleteDeployFiles(row);
      return;
    }
    await notifyAdmins(row.slug, row.page.description);
  } catch (error) {
    if (!isLastAttempt) throw error;
    console.error(`[jobs] deploy ${deployId} failed permanently`, error);
    await markFailed(
      deployId,
      "Something went wrong while publishing your files. Please try uploading again.",
    );
    await deleteDeployFiles(row);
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
    const admins = await listAdmins();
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
