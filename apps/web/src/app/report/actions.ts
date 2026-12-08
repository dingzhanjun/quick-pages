"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { createReport } from "@/lib/moderation";
import { slugSchema } from "@/lib/page-input";
import { verifyTurnstile } from "@/lib/turnstile";

export interface ReportState {
  ok?: boolean;
  message?: string;
}

const reportSchema = z.object({
  slug: slugSchema,
  reason: z
    .string({ error: "Tell us what's wrong with this page" })
    .trim()
    .min(10, "Please describe the problem in at least 10 characters")
    .max(2000, "Please keep it under 2000 characters"),
  email: z
    .string()
    .trim()
    .max(200)
    .transform((v) => v || null)
    .pipe(z.email("That email address doesn't look right").nullable()),
});

export async function submitReport(_prev: ReportState, form: FormData): Promise<ReportState> {
  const requestHeaders = await headers();
  // Set by Cloudflare (see lib/auth.ts on why only this header is trusted).
  const ip = requestHeaders.get("cf-connecting-ip");
  if (!(await verifyTurnstile(String(form.get("captcha") ?? ""), ip))) {
    return { message: "Please complete the bot check and try again." };
  }
  const parsed = reportSchema.safeParse({
    slug: form.get("slug"),
    reason: form.get("reason"),
    email: form.get("email") ?? "",
  });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message };
  const found = await createReport(parsed.data.slug, parsed.data.reason, parsed.data.email);
  if (!found) return { message: "We couldn't find a published page at that address." };
  return { ok: true, message: "Thank you. We'll review this page." };
}
