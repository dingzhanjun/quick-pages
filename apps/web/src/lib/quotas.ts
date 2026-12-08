import "server-only";
import { and, count, eq, gt, ne } from "drizzle-orm";
import { db } from "@/db";
import { deploys, pages } from "@/db/schema";
import { env } from "./env";

interface QuotaUser {
  id: string;
  isAdmin?: boolean | null;
}

/** Pages that count toward the limit: everything except pages an admin took down. */
export async function countActivePages(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(pages)
    .where(and(eq(pages.ownerId, userId), ne(pages.status, "taken_down")));
  return row?.n ?? 0;
}

export function pageLimitMessage(activePages: number, limit: number): string | null {
  return activePages >= limit
    ? `You can have up to ${limit} pages. Delete one you no longer need to upload a new page.`
    : null;
}

export function uploadRateMessage(recentUploads: number, limit: number): string | null {
  return recentUploads >= limit
    ? `You've reached ${limit} uploads in the last hour. Please try again later.`
    : null;
}

/** Error message if the user may not create another page, else null. */
export async function checkPageLimit(user: QuotaUser): Promise<string | null> {
  if (user.isAdmin) return null;
  return pageLimitMessage(await countActivePages(user.id), env().MAX_PAGES_PER_USER);
}

/** Error message if the user has uploaded (or renamed) too often in the last hour, else null. */
export async function checkUploadRate(user: QuotaUser): Promise<string | null> {
  if (user.isAdmin) return null;
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const [row] = await db
    .select({ n: count() })
    .from(deploys)
    .innerJoin(pages, eq(deploys.pageId, pages.id))
    .where(and(eq(pages.ownerId, user.id), gt(deploys.createdAt, since)));
  return uploadRateMessage(row?.n ?? 0, env().MAX_UPLOADS_PER_HOUR);
}
