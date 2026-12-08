import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { pages } from "@/db/schema";

export async function isSlugTaken(slug: string): Promise<boolean> {
  const existing = await db
    .select({ id: pages.id })
    .from(pages)
    .where(eq(pages.slug, slug))
    .limit(1);
  return existing.length > 0;
}

/** Postgres unique-violation on the slug index (two uploads racing for the same address). */
export function isSlugConflict(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string; constraint_name?: string } })?.cause ?? error;
  const pgError = cause as { code?: string; constraint_name?: string };
  return pgError?.code === "23505" && pgError.constraint_name === "pages_slug_idx";
}
