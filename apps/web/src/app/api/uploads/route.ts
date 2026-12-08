import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { connection } from "next/server";
import { db } from "@/db";
import { deploys, pages } from "@/db/schema";
import { enqueueProcessDeploy } from "@/jobs/boss";
import { uploadPath } from "@/jobs/process-deploy";
import { auth } from "@/lib/auth";
import { env } from "@/lib/env";
import { newPageSchema } from "@/lib/page-input";
import { isSlugConflict, isSlugTaken } from "@/lib/pages";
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
 * Creates a page from an uploaded ZIP. This route is excluded from proxy.ts (the proxy would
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
    return error(`The ZIP file must be smaller than ${MAX_ZIP_MB} MB.`, 413, "file");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return error("The upload could not be read. Please try again.", 400);
  }

  const fields = newPageSchema.safeParse({
    slug: form.get("slug"),
    description: form.get("description"),
    lifetime: form.get("lifetime"),
  });
  if (!fields.success) {
    const issue = fields.error.issues[0];
    return error(issue?.message ?? "Invalid form", 400, issue?.path[0]?.toString());
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return error("Choose a ZIP file to upload.", 400, "file");
  if (file.size > UPLOAD_LIMITS.maxCompressedBytes) {
    return error(`The ZIP file must be smaller than ${MAX_ZIP_MB} MB.`, 413, "file");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!looksLikeZip(bytes)) return error("That file is not a ZIP archive.", 400, "file");

  const { slug, description, lifetime } = fields.data;
  if (await isSlugTaken(slug)) return error("That address is already taken.", 409, "slug");

  const pageId = crypto.randomUUID();
  const deployId = crypto.randomUUID();
  const path = uploadPath(deployId);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);

  try {
    await db.transaction(async (tx) => {
      await tx.insert(pages).values({
        id: pageId,
        ownerId: session.user.id,
        slug,
        description,
        lifetime,
        pendingDeployId: deployId,
      });
      await tx.insert(deploys).values({
        id: deployId,
        pageId,
        originalFilename: file.name.slice(0, 255),
        storagePrefix: siteFilesPrefix(pageId, deployId),
        status: "processing",
      });
    });
  } catch (err) {
    await rm(path, { force: true });
    if (isSlugConflict(err)) return error("That address is already taken.", 409, "slug");
    throw err;
  }

  await enqueueProcessDeploy(deployId);
  return Response.json({ pageId, deployId }, { status: 201 });
}

/** ZIP files start with a local file header, or an end-of-central-directory record if empty. */
function looksLikeZip(bytes: Uint8Array): boolean {
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06)
  );
}
