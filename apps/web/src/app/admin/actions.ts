"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { reports, user } from "@/db/schema";
import { isListedAdmin } from "@/lib/admins";
import { auth } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import {
  approveDeploy,
  ModerationError,
  rejectDeploy,
  suspendUser,
  takeDownPage,
  unsuspendUser,
} from "@/lib/moderation";

export interface AdminActionState {
  ok?: boolean;
  message?: string;
}

const reasonSchema = z
  .string({ error: "Give a reason" })
  .trim()
  .min(5, "Give a reason (at least 5 characters); the owner will see it")
  .max(1000, "Keep the reason under 1000 characters");

/** Server Actions are public endpoints: every admin action re-checks the caller. */
async function requireAdminSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user.isAdmin) throw new Error("Not allowed");
  return session;
}

async function run(fn: () => Promise<void>, success: string): Promise<AdminActionState> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof ModerationError) return { message: error.message };
    throw error;
  }
  refresh();
  return { ok: true, message: success };
}

export async function approve(deployId: string): Promise<AdminActionState> {
  await requireAdminSession();
  return run(() => approveDeploy(deployId), "Approved and published.");
}

export async function reject(
  deployId: string,
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  await requireAdminSession();
  const reason = reasonSchema.safeParse(form.get("reason"));
  if (!reason.success) return { message: reason.error.issues[0]?.message };
  return run(() => rejectDeploy(deployId, reason.data), "Rejected. The owner was told why.");
}

export async function takeDown(
  pageId: string,
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  await requireAdminSession();
  const reason = reasonSchema.safeParse(form.get("reason"));
  if (!reason.success) return { message: reason.error.issues[0]?.message };
  return run(() => takeDownPage(pageId, reason.data), "Page taken down.");
}

export async function suspend(
  userId: string,
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  const session = await requireAdminSession();
  if (userId === session.user.id) return { message: "You can't suspend yourself." };
  const reason = reasonSchema.safeParse(form.get("reason"));
  if (!reason.success) return { message: reason.error.issues[0]?.message };
  return run(
    () => suspendUser(userId, reason.data),
    "Account suspended and all its pages taken down.",
  );
}

export async function unsuspend(userId: string): Promise<AdminActionState> {
  await requireAdminSession();
  return run(() => unsuspendUser(userId), "Account can sign in again.");
}

export async function dismissReport(reportId: string): Promise<AdminActionState> {
  await requireAdminSession();
  return run(async () => {
    await db.delete(reports).where(eq(reports.id, reportId));
  }, "Report dismissed.");
}

const emailSchema = z.email("Enter the email address of an existing account").trim().toLowerCase();

/** Makes an existing, confirmed, non-suspended account an admin (the is_admin flag). */
export async function promoteAdmin(
  _prev: AdminActionState,
  form: FormData,
): Promise<AdminActionState> {
  await requireAdminSession();
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return { message: email.error.issues[0]?.message };
  const target = await db.query.user.findFirst({ where: eq(user.email, email.data) });
  if (!target) return { message: "No account uses that email. They need to sign up first." };
  if (!target.emailVerified) return { message: "That account hasn't confirmed its email yet." };
  if (target.suspendedAt)
    return { message: "That account is suspended. Lift the suspension first." };
  if (target.isAdmin) return { message: `${target.email} is already an admin.` };

  await db.update(user).set({ isAdmin: true }).where(eq(user.id, target.id));
  await sendEmail({
    to: target.email,
    subject: "You're now a quick-page admin",
    text: "You can now review and publish pages, handle reports and manage admins.",
    action: { label: "Open the review queue", url: `${env().APP_URL}/admin` },
  }).catch((e) => console.error("[admin] email failed", e));
  refresh();
  return { ok: true, message: `${target.email} is now an admin.` };
}

/** Removes admin rights granted on this page. ADMIN_EMAILS admins can only be changed in config. */
export async function demoteAdmin(userId: string): Promise<AdminActionState> {
  const session = await requireAdminSession();
  if (userId === session.user.id) return { message: "You can't remove your own admin rights." };
  const target = await db.query.user.findFirst({ where: eq(user.id, userId) });
  if (!target) return { message: "Account not found." };
  await db.update(user).set({ isAdmin: false }).where(eq(user.id, userId));
  refresh();
  return {
    ok: true,
    message: isListedAdmin(target)
      ? `Removed. ${target.email} stays an admin because it's listed in ADMIN_EMAILS.`
      : `${target.email} is no longer an admin.`,
  };
}
