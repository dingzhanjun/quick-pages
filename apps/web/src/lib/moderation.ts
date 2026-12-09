import "server-only";
import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { deploys, pages, reports, session, user } from "@/db/schema";
import { isPlatformAdmin, listAdmins } from "./admins";
import { sendEmail } from "./email";
import { env } from "./env";
import {
  computeExpiresAt,
  deleteDeployFiles,
  pageEntry,
  supersedePendingDeploy,
} from "./page-lifecycle";
import { deletePrefix, publishPage, unpublishPage } from "./storage";

export class ModerationError extends Error {}

/**
 * Publishes a pending deploy. Order matters for crash safety: the Worker's KV entry is written
 * first (idempotent), then the database; the replaced live deploy's files are removed last. If any
 * step fails, approving again repeats the same safe steps. A deploy built for a different slug
 * applies the owner's rename.
 */
export async function approveDeploy(deployId: string): Promise<void> {
  const deploy = await db.query.deploys.findFirst({
    where: eq(deploys.id, deployId),
    with: { page: true },
  });
  if (!deploy || deploy.status !== "pending_review")
    throw new ModerationError("This version is no longer waiting for review.");
  const { page } = deploy;
  if (page.pendingDeployId !== deploy.id)
    throw new ModerationError("A newer version of this page replaced this one.");
  if (page.status === "taken_down") throw new ModerationError("This page was taken down.");

  const renaming = deploy.slug !== page.slug;
  if (renaming) {
    const [clash] = await db
      .select({ id: pages.id })
      .from(pages)
      .where(and(eq(pages.slug, deploy.slug), ne(pages.id, page.id)));
    if (clash)
      throw new ModerationError(`Another page already uses "${deploy.slug}". Reject this rename.`);
  }

  const approvedAt = new Date();
  const expiresAt = computeExpiresAt(page.lifetime, approvedAt);
  const entry = pageEntry({ ...page, liveDeployId: deploy.id, expiresAt })!;
  await publishPage(deploy.slug, entry);

  const previousLiveId = page.liveDeployId;
  await db.transaction(async (tx) => {
    await tx
      .update(deploys)
      .set({ status: "approved", reviewedAt: approvedAt })
      .where(eq(deploys.id, deploy.id));
    if (previousLiveId) {
      await tx.update(deploys).set({ status: "superseded" }).where(eq(deploys.id, previousLiveId));
    }
    await tx
      .update(pages)
      .set({
        status: "live",
        slug: deploy.slug,
        liveDeployId: deploy.id,
        pendingDeployId: null,
        expiresAt,
      })
      .where(eq(pages.id, page.id));
  });

  if (renaming)
    await unpublishPage(page.slug).catch((e) => console.error("[moderation] unpublish failed", e));
  if (previousLiveId) {
    const previous = await db.query.deploys.findFirst({ where: eq(deploys.id, previousLiveId) });
    if (previous) await deleteDeployFiles(previous);
  }

  await notifyOwner(page.ownerId, `Your page is live: ${deploy.slug}`, {
    text: renaming
      ? `Your page was approved and moved to its new address. The old address (${page.slug}) no longer works.`
      : "Your page was approved and is now online.",
    action: { label: "Open your page", url: `${env().PAGES_URL}/${deploy.slug}/` },
  });
}

export async function rejectDeploy(deployId: string, reason: string): Promise<void> {
  const deploy = await db.query.deploys.findFirst({
    where: eq(deploys.id, deployId),
    with: { page: true },
  });
  if (!deploy || deploy.status !== "pending_review")
    throw new ModerationError("This version is no longer waiting for review.");
  await db.transaction(async (tx) => {
    await tx
      .update(deploys)
      .set({ status: "rejected", reviewNote: reason, reviewedAt: new Date() })
      .where(eq(deploys.id, deploy.id));
    await tx
      .update(pages)
      .set({ pendingDeployId: null })
      .where(and(eq(pages.id, deploy.pageId), eq(pages.pendingDeployId, deploy.id)));
  });
  await notifyOwner(deploy.page.ownerId, `Your page was not approved: ${deploy.slug}`, {
    text: `Your upload for "${deploy.slug}" was not approved.\n\nReason: ${reason}\n\nYou can upload a corrected version from your dashboard.`,
    action: { label: "Open dashboard", url: `${env().APP_URL}/dashboard/pages/${deploy.pageId}` },
  });
}

/** Removes a page from the public site and deletes its files. The row stays as a record. */
export async function takeDownPage(
  pageId: string,
  reason: string,
  { notify = true } = {},
): Promise<void> {
  const page = await db.query.pages.findFirst({ where: eq(pages.id, pageId) });
  if (!page) throw new ModerationError("Page not found.");
  await unpublishPage(page.slug);
  await supersedePendingDeploy(page);
  await db
    .update(pages)
    .set({ status: "taken_down", pendingDeployId: null, passwordHash: null })
    .where(eq(pages.id, page.id));
  // Deleted immediately: the KV entry is eventually consistent (~60 s), the files are not.
  await deletePrefix(`sites/${page.id}/`);
  await deletePrefix(`uploads/${page.id}/`);
  if (notify) {
    await notifyOwner(page.ownerId, `Your page was removed: ${page.slug}`, {
      text: `Your page "${page.slug}" was removed from quick-page.\n\nReason: ${reason}`,
    });
  }
}

/** Suspends an account: takes down all its pages, ends its sessions and blocks sign-in. */
export async function suspendUser(userId: string, reason: string): Promise<void> {
  const target = await db.query.user.findFirst({ where: eq(user.id, userId) });
  if (!target) throw new ModerationError("User not found.");
  if (isPlatformAdmin(target))
    throw new ModerationError("Admins can't be suspended. Remove their admin rights first.");

  await db.update(user).set({ suspendedAt: new Date() }).where(eq(user.id, userId));
  await db.delete(session).where(eq(session.userId, userId));
  const owned = await db
    .select({ id: pages.id })
    .from(pages)
    .where(and(eq(pages.ownerId, userId), ne(pages.status, "taken_down")));
  for (const page of owned) await takeDownPage(page.id, reason, { notify: false });
  await sendEmail({
    to: target.email,
    subject: "Your quick-page account was suspended",
    text: `Your quick-page account was suspended and your pages were removed.\n\nReason: ${reason}`,
  }).catch((e) => console.error("[moderation] email failed", e));
}

/** Lets the account sign in again. Pages taken down stay down. */
export async function unsuspendUser(userId: string): Promise<void> {
  await db.update(user).set({ suspendedAt: null }).where(eq(user.id, userId));
}

/** Stores an abuse report for a published page and tells the admins. Returns false if no such page. */
export async function createReport(
  slug: string,
  reason: string,
  reporterEmail: string | null,
): Promise<boolean> {
  const page = await db.query.pages.findFirst({
    where: and(eq(pages.slug, slug), inArray(pages.status, ["live", "expired"])),
  });
  if (!page) return false;
  await db.insert(reports).values({ pageId: page.id, reason, reporterEmail });
  const admins = await listAdmins();
  for (const admin of admins) {
    await sendEmail({
      to: admin.email,
      subject: `Page reported: ${slug}`,
      text: `Someone reported the page "${slug}".\n\nReason: ${reason}`,
      action: { label: "Open reports", url: `${env().APP_URL}/admin/reports` },
    }).catch((e) => console.error("[moderation] email failed", e));
  }
  return true;
}

async function notifyOwner(
  ownerId: string,
  subject: string,
  body: { text: string; action?: { label: string; url: string } },
) {
  try {
    const owner = await db.query.user.findFirst({ where: eq(user.id, ownerId) });
    if (owner) await sendEmail({ to: owner.email, subject, ...body });
  } catch (error) {
    // The moderation decision is already saved; a missed email must not undo or fail it.
    console.error("[moderation] failed to notify owner", error);
  }
}
