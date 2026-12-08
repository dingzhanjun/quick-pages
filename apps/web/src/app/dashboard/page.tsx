import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { Suspense } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { db } from "@/db";
import { deploys, pages } from "@/db/schema";
import { env } from "@/lib/env";
import { LIFETIME_LABELS } from "@/lib/page-input";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Dashboard · quick-page" };

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

async function Dashboard() {
  const user = await requireUser();
  const rows = await db.query.pages.findMany({
    where: eq(pages.ownerId, user.id),
    orderBy: desc(pages.createdAt),
    with: { deploys: { orderBy: desc(deploys.createdAt), limit: 1 } },
  });
  const pagesUrl = env().PAGES_URL;
  const pagesHost = pagesUrl.replace(/^https?:\/\//, "");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Your pages</h1>
        <div className="flex gap-3">
          {user.isAdmin && (
            <Link
              href="/admin"
              className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium dark:border-neutral-700"
            >
              Review queue
            </Link>
          )}
          <Link
            href="/dashboard/new"
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
          >
            Upload a page
          </Link>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-neutral-600 dark:text-neutral-400">
          You haven&apos;t uploaded any pages yet.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200 rounded-md border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {rows.map((page) => {
            const status = describeStatus(page.status, page.deploys[0]);
            return (
              <li key={page.id} className="flex flex-col gap-1 px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {pagesHost}/{page.slug}/
                  </span>
                  <span
                    className={`text-sm ${status.tone === "error" ? "text-red-600 dark:text-red-400" : "text-neutral-500"}`}
                  >
                    {status.label}
                  </span>
                </div>
                <p className="text-sm text-neutral-600 dark:text-neutral-400">{page.description}</p>
                {status.detail && (
                  <p className="text-sm text-red-700 dark:text-red-300">{status.detail}</p>
                )}
                <p className="text-xs text-neutral-500">
                  Online for: {LIFETIME_LABELS[page.lifetime]}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-sm text-neutral-500">
        Signed in as {user.name} ({user.email})
      </p>
      <div>
        <SignOutButton />
      </div>
    </>
  );
}

type Deploy = typeof deploys.$inferSelect;

function describeStatus(
  pageStatus: (typeof pages.$inferSelect)["status"],
  latest: Deploy | undefined,
): { label: string; detail?: string | null; tone?: "error" } {
  if (pageStatus === "taken_down") return { label: "Removed", tone: "error" };
  if (pageStatus === "expired") return { label: "Expired" };
  const live = pageStatus === "live";
  switch (latest?.status) {
    case "processing":
    case "uploading":
      return { label: live ? "Live · processing update" : "Processing upload…" };
    case "pending_review":
      return { label: live ? "Live · update waiting for approval" : "Waiting for approval" };
    case "failed":
      return { label: "Upload failed", detail: latest.failureReason, tone: "error" };
    case "rejected":
      return { label: "Not approved", detail: latest.reviewNote, tone: "error" };
    default:
      return { label: live ? "Live" : "Pending" };
  }
}
