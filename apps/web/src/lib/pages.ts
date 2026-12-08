import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { deploys, pages } from "@/db/schema";
import { ACTIVE_DEPLOY_STATUSES } from "./page-lifecycle";

/** A slug is taken by a page using it, or by a pending rename waiting for approval. */
export async function isSlugTaken(slug: string): Promise<boolean> {
  const [page] = await db.select({ id: pages.id }).from(pages).where(eq(pages.slug, slug)).limit(1);
  if (page) return true;
  const [rename] = await db
    .select({ id: deploys.id })
    .from(deploys)
    .where(and(eq(deploys.slug, slug), inArray(deploys.status, [...ACTIVE_DEPLOY_STATUSES])))
    .limit(1);
  return Boolean(rename);
}

/** Postgres unique-violation on the slug index (two uploads racing for the same address). */
export function isSlugConflict(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string; constraint_name?: string } })?.cause ?? error;
  const pgError = cause as { code?: string; constraint_name?: string };
  return pgError?.code === "23505" && pgError.constraint_name === "pages_slug_idx";
}

/** The page if it exists and belongs to `userId`. */
export async function findOwnedPage(pageId: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/.test(pageId)) return undefined;
  const page = await db.query.pages.findFirst({ where: eq(pages.id, pageId) });
  return page?.ownerId === userId ? page : undefined;
}
