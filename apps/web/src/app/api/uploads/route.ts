import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { connection } from "next/server";
import { db } from "@/db";
import { deploys, pages } from "@/db/schema";
import { enqueueProcessDeploy } from "@/jobs/boss";
import { uploadPath } from "@/jobs/process-deploy";
import { auth } from "@/lib/auth";
import { env } from "@/lib/env";
import { isZip, looksLikeHtml } from "@quick-page/zip";
import { eq } from "drizzle-orm";
import { newPageSchema, pageDescriptionSchema } from "@/lib/page-input";
import { supersedePendingDeploy } from "@/lib/page-lifecycle";
import { findOwnedPage, isSlugConflict, isSlugTaken } from "@/lib/pages";
import { checkPageLimit, checkUploadRate } from "@/lib/quotas";
import { isAllowedRequestOrigin } from "@/lib/same-origin";
import { siteFilesPrefix } from "@/lib/storage";
import { UPLOAD_LIMITS } from "@/lib/upload-limits";

// Room for the form fields around the ZIP itself.
const MAX_REQUEST_BYTES = UPLOAD_LIMITS.maxCompressedBytes + 1024 * 1024;
const MAX_ZIP_MB = Math.round(UPLOAD_LIMITS.maxCompressedBytes / 1024 / 1024);

function error(message: string, status: number, field?: string) {
  return Response.json({ error: message, field }, { status });
}

/**
 * Creates a page from an uploaded ZIP, or (with `pageId`) uploads a new version of one. This route is excluded from proxy.ts (the proxy would
 * buffer and truncate large bodies), so it performs the CSRF origin check itself.
 */
export async function POST(request: Request) {
  await connection();
  if (!isAllowedRequestOrigin(request, new URL(env().APP_URL).origin)) {
    return error("Cross-origin request rejected", 403);
  }
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return error("Please sign in again.", 401);

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_REQUEST_BYTES)
    return error(`The file must be smaller than ${MAX_ZIP_MB} MB.`, 413, "file");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return error("The upload could not be read. Please try again.", 400);
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return error("Choose a ZIP or HTML file to upload.", 400, "file");
  }
  if (file.size > UPLOAD_LIMITS.maxCompressedBytes) {
    return error(`The file must be smaller than ${MAX_ZIP_MB} MB.`, 413, "file");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  // A ZIP of a whole site, or a single HTML page (published as index.html whatever its name;
  // a file without .html is accepted when its content is HTML).
  if (!isZip(bytes) && !/\.html?$/i.test(file.name) && !looksLikeHtml(bytes)) {
    return error("Upload a ZIP file or a single .html file.", 400, "file");
  }
  const filename = file.name.slice(0, 255);

  const rateError = await checkUploadRate(session.user);
  if (rateError) return error(rateError, 429);

  const pageId = form.get("pageId");
  return typeof pageId === "string" && pageId
    ? uploadNewVersion(pageId, form, bytes, filename, session.user.id)
    : createPage(form, bytes, filename, session.user);
}

/** First upload: creates the page (reserving its slug) and its first deploy. */
async function createPage(
  form: FormData,
  bytes: Uint8Array,
  filename: string,
  user: { id: string; isAdmin?: boolean | null },
) {
  const userId = user.id;
  const limitError = await checkPageLimit(user);
  if (limitError) return error(limitError, 403);
  const fields = newPageSchema.safeParse({
    slug: form.get("slug"),
    description: form.get("description"),
    ogDescription: form.get("ogDescription"),
    lifetime: form.get("lifetime"),
  });
  if (!fields.success) return fieldError(fields.error);
  const { slug, description, ogDescription, lifetime } = fields.data;
  if (await isSlugTaken(slug)) return error("That address is already taken.", 409, "slug");

  const pageId = crypto.randomUUID();
  const deployId = crypto.randomUUID();
  const path = await saveUpload(deployId, bytes);
  try {
    await db.transaction(async (tx) => {
      await tx.insert(pages).values({
        id: pageId,
        ownerId: userId,
        slug,
        description,
        ogDescription,
        lifetime,
        pendingDeployId: deployId,
      });
      await tx.insert(deploys).values(newDeploy(pageId, deployId, slug, filename));
    });
  } catch (err) {
    await rm(path, { force: true });
    if (isSlugConflict(err)) return error("That address is already taken.", 409, "slug");
    throw err;
  }
  await enqueueProcessDeploy(deployId);
  return Response.json({ pageId, deployId }, { status: 201 });
}

/**
 * New version of an existing page. Replaces any version still waiting for review; the live
 * version keeps serving until this one is approved. A pending rename is carried over.
 */
async function uploadNewVersion(
  pageId: string,
  form: FormData,
  bytes: Uint8Array,
  filename: string,
  userId: string,
) {
  const page = await findOwnedPage(pageId, userId);
  if (!page) return error("Page not found.", 404);
  if (page.status === "taken_down")
    return error("This page was removed and can't be updated.", 403);
  const description = pageDescriptionSchema.safeParse(form.get("description"));
  if (!description.success) return fieldError(description.error, "description");

  const pending = await supersedePendingDeploy(page);
  const slug = pending?.slug ?? page.slug;
  const deployId = crypto.randomUUID();
  const path = await saveUpload(deployId, bytes);
  try {
    await db.transaction(async (tx) => {
      await tx.insert(deploys).values(newDeploy(page.id, deployId, slug, filename));
      await tx
        .update(pages)
        .set({ pendingDeployId: deployId, description: description.data })
        .where(eq(pages.id, page.id));
    });
  } catch (err) {
    await rm(path, { force: true });
    throw err;
  }
  await enqueueProcessDeploy(deployId);
  return Response.json({ pageId: page.id, deployId }, { status: 201 });
}

function newDeploy(pageId: string, deployId: string, slug: string, originalFilename: string) {
  return {
    id: deployId,
    pageId,
    slug,
    originalFilename,
    storagePrefix: siteFilesPrefix(pageId, deployId),
    status: "processing" as const,
  };
}

async function saveUpload(deployId: string, bytes: Uint8Array): Promise<string> {
  const path = uploadPath(deployId);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
  return path;
}

function fieldError(
  zodError: { issues: { message: string; path: PropertyKey[] }[] },
  field?: string,
) {
  const issue = zodError.issues[0];
  return error(issue?.message ?? "Invalid form", 400, field ?? issue?.path[0]?.toString());
}
