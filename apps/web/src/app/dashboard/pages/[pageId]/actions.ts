"use server";

import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { hashPagePassword } from "@quick-page/page-access";
import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { deploys, pages } from "@/db/schema";
import { enqueueProcessDeploy } from "@/jobs/boss";
import { uploadPath } from "@/jobs/process-deploy";
import { auth } from "@/lib/auth";
import { env } from "@/lib/env";
import { lifetimeSchema, pagePasswordSchema, slugSchema } from "@/lib/page-input";
import { computeExpiresAt, syncLivePage, supersedePendingDeploy } from "@/lib/page-lifecycle";
import { findOwnedPage, isSlugTaken } from "@/lib/pages";
import { checkUploadRate } from "@/lib/quotas";
import {
  deletePrefix,
  getObject,
  originalUploadKey,
  siteFilesPrefix,
  unpublishPage,
} from "@/lib/storage";

export interface ActionState {
  ok?: boolean;
  message?: string;
}

/** The page, if it exists and belongs to the signed-in user. Server Actions are public endpoints. */
async function ownedPage(pageId: string) {
  return (await ownedPageWithUser(pageId)).page;
}

async function ownedPageWithUser(pageId: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  const page = await findOwnedPage(pageId, session.user.id);
  if (!page) throw new Error("Page not found");
  return { page, user: session.user };
}

export async function setPagePassword(
  pageId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const page = await ownedPage(pageId);
  const password = pagePasswordSchema.safeParse(form.get("password"));
  if (!password.success) return { message: password.error.issues[0]?.message };
  const hash = await hashPagePassword(env().PAGE_SIGNING_SECRET, page.id, password.data);
  // A new version invalidates every visitor's existing unlock cookie.
  await db
    .update(pages)
    .set({ passwordHash: hash, passwordVersion: page.passwordVersion + 1 })
    .where(eq(pages.id, page.id));
  await syncLivePage(page.id);
  refresh();
  return { ok: true, message: "Password saved. Visitors now need it to open the page." };
}

export async function removePagePassword(pageId: string): Promise<ActionState> {
  const page = await ownedPage(pageId);
  await db
    .update(pages)
    .set({ passwordHash: null, passwordVersion: page.passwordVersion + 1 })
    .where(eq(pages.id, page.id));
  await syncLivePage(page.id);
  refresh();
  return { ok: true, message: "Password removed. The page is public." };
}

export async function setPageLifetime(
  pageId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const page = await ownedPage(pageId);
  const lifetime = lifetimeSchema.safeParse(form.get("lifetime"));
  if (!lifetime.success) return { message: lifetime.error.issues[0]?.message };

  let expiresAt = page.expiresAt;
  if (page.liveDeployId) {
    const live = await db.query.deploys.findFirst({ where: eq(deploys.id, page.liveDeployId) });
    expiresAt = computeExpiresAt(lifetime.data, live?.reviewedAt ?? new Date());
  }
  await db.update(pages).set({ lifetime: lifetime.data, expiresAt }).where(eq(pages.id, page.id));
  await syncLivePage(page.id);
  refresh();
  const expired = expiresAt && expiresAt.getTime() <= Date.now();
  return {
    ok: true,
    message: expired
      ? "Saved. That period has already passed, so the page is now offline."
      : "Saved.",
  };
}

/**
 * Requests a new address. Rewritten links inside the page contain the address, so the newest
 * version is re-processed for the new slug; approving that version applies the rename.
 */
export async function requestRename(
  pageId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const { page, user } = await ownedPageWithUser(pageId);
  // A rename re-processes the page, so it counts as an upload.
  const rateError = await checkUploadRate(user);
  if (rateError) return { message: rateError };
  const slug = slugSchema.safeParse(form.get("slug"));
  if (!slug.success) return { message: slug.error.issues[0]?.message };
  if (slug.data === page.slug) return { message: "That is already the page's address." };
  if (page.status === "taken_down")
    return { message: "This page was removed and can't be changed." };

  const pendingId = page.pendingDeployId;
  const pending = pendingId
    ? await db.query.deploys.findFirst({ where: eq(deploys.id, pendingId) })
    : undefined;
  if (pending?.status === "processing")
    return { message: "Wait until the current upload has finished processing." };
  if (pending?.slug === slug.data)
    return { message: "That rename is already waiting for approval." };
  if (await isSlugTaken(slug.data)) return { message: "That address is already taken." };

  // Rename the newest content: the version waiting for review if there is one, else the live one.
  const sourceId = pending?.status === "pending_review" ? pending.id : page.liveDeployId;
  if (!sourceId) return { message: "Upload your page first, then rename it." };
  const source = await db.query.deploys.findFirst({ where: eq(deploys.id, sourceId) });
  if (!source) return { message: "Upload your page first, then rename it." };

  const zip = await getObject(originalUploadKey(page.id, source.id));
  const deployId = crypto.randomUUID();
  const path = uploadPath(deployId);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, zip);

  await supersedePendingDeploy(page);
  await db.transaction(async (tx) => {
    await tx.insert(deploys).values({
      id: deployId,
      pageId: page.id,
      slug: slug.data,
      originalFilename: source.originalFilename,
      storagePrefix: siteFilesPrefix(page.id, deployId),
      status: "processing",
    });
    await tx.update(pages).set({ pendingDeployId: deployId }).where(eq(pages.id, page.id));
  });
  await enqueueProcessDeploy(deployId);
  refresh();
  return {
    ok: true,
    message: `Rename to "${slug.data}" sent for approval. The current address keeps working until then.`,
  };
}

export async function deletePage(
  pageId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const page = await ownedPage(pageId);
  if (form.get("confirm") !== page.slug) return { message: `Type ${page.slug} to confirm.` };

  // Stop serving first, then remove files; the row goes last so a failed cleanup can be retried.
  await unpublishPage(page.slug);
  await deletePrefix(`sites/${page.id}/`);
  await deletePrefix(`uploads/${page.id}/`);
  await db.delete(pages).where(and(eq(pages.id, page.id), eq(pages.ownerId, page.ownerId)));
  redirect("/dashboard");
}
