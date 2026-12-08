"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { reports } from "@/db/schema";
import { auth } from "@/lib/auth";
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
