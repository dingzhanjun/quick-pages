import { signPreviewGrant } from "@quick-page/page-access";
import { eq } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { deploys } from "@/db/schema";
import { auth } from "@/lib/auth";
import { env } from "@/lib/env";

const PREVIEW_TTL_MS = 60 * 60 * 1000;
// Superseded deploys have had their files deleted.
const PREVIEWABLE = new Set(["pending_review", "approved", "rejected"]);

/**
 * Sends the page owner (or an admin) to a signed preview of a deploy on pages.levrallc.com.
 * The link is minted on click so no long-lived preview tokens sit in rendered HTML.
 */
export async function GET(request: Request, { params }: RouteContext<"/preview/[deployId]">) {
  await connection();
  const { deployId } = await params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.redirect(new URL("/sign-in", env().APP_URL), 303);

  const deploy = /^[0-9a-f-]{36}$/.test(deployId)
    ? await db.query.deploys.findFirst({ where: eq(deploys.id, deployId), with: { page: true } })
    : undefined;
  const allowed = deploy && (deploy.page.ownerId === session.user.id || session.user.isAdmin);
  if (!deploy || !allowed || !PREVIEWABLE.has(deploy.status)) {
    return new Response("Preview not available", { status: 404 });
  }

  const { PAGE_SIGNING_SECRET, PAGES_URL } = env();
  const token = await signPreviewGrant(
    PAGE_SIGNING_SECRET,
    { slug: deploy.page.slug, pageId: deploy.pageId, deployId: deploy.id },
    Date.now() + PREVIEW_TTL_MS,
  );
  return Response.redirect(`${PAGES_URL}/_qp/preview?token=${encodeURIComponent(token)}`, 303);
}
