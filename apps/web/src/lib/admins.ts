import "server-only";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import { env } from "./env";

/**
 * Who is a platform admin. An account is an admin if either:
 *  - its email is in ADMIN_EMAILS and that email is confirmed (the bootstrap / always-on admins), or
 *  - an admin promoted it on /admin/admins (the `is_admin` column).
 * ADMIN_EMAILS is read live and never copied into the database, so removing an address from it
 * removes that admin (unless they were also promoted). Requiring a confirmed email stops anyone
 * from signing up with a listed address before its owner does.
 */
export interface AdminCandidate {
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

export function parseAdminEmails(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

function listedEmails(): Set<string> {
  return parseAdminEmails(env().ADMIN_EMAILS);
}

/** True when the account is an admin because of ADMIN_EMAILS. */
export function isListedAdmin(candidate: Pick<AdminCandidate, "email" | "emailVerified">): boolean {
  return candidate.emailVerified && listedEmails().has(candidate.email.toLowerCase());
}

export function isPlatformAdmin(candidate: AdminCandidate): boolean {
  return candidate.isAdmin || isListedAdmin(candidate);
}

/** Every current admin account (for notifications and the admin list). Suspended ones excluded. */
export async function listAdmins() {
  const listed = [...listedEmails()];
  const byFlag = eq(user.isAdmin, true);
  const byList =
    listed.length > 0 ? and(eq(user.emailVerified, true), inArray(user.email, listed)) : undefined;
  return db.query.user.findMany({
    where: and(byList ? or(byFlag, byList) : byFlag, isNull(user.suspendedAt)),
    orderBy: user.email,
  });
}
