import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { Suspense } from "react";
import { CopyButton } from "@/components/copy-button";
import { primaryActionColors } from "@/components/ui";
import { db } from "@/db";
import { deploys, pages } from "@/db/schema";
import { env } from "@/lib/env";
import { LIFETIME_LABELS } from "@/lib/page-input";
import { describeStatus } from "@/lib/page-status";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Dashboard · levrapage" };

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
  const pageLimit = env().MAX_PAGES_PER_USER;
  const rows = await db.query.pages.findMany({
    where: eq(pages.ownerId, user.id),
    orderBy: desc(pages.createdAt),
    with: { deploys: { orderBy: desc(deploys.createdAt), limit: 1 } },
  });
  const activePages = rows.filter((p) => p.status !== "taken_down").length;
  const atLimit = !user.isAdmin && activePages >= pageLimit;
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
              Admin
            </Link>
          )}
          {atLimit ? null : (
            <Link
              href="/dashboard/new"
              className={`rounded-md px-4 py-2 text-sm font-medium ${primaryActionColors}`}
            >
              Upload a page
            </Link>
          )}
        </div>
      </div>
      {!user.isAdmin && (
        <p className="text-sm text-neutral-500">
          {activePages} of {pageLimit} pages used.
          {atLimit && " Delete a page you no longer need to upload a new one."}
        </p>
      )}

      {rows.length === 0 ? (
        <p className="text-neutral-600 dark:text-neutral-400">
          You haven&apos;t uploaded any pages yet.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-neutral-200 rounded-md border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {rows.map((page) => {
            const status = describeStatus(page, page.deploys[0]);
            // The public link only opens something while the page is live.
            const isLive =
              page.status === "live" && !(page.expiresAt && page.expiresAt <= new Date());
            const publicUrl = `${pagesUrl.replace(/\/$/, "")}/${page.slug}/`;
            return (
              <li key={page.id} className="flex flex-col gap-1 px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="flex items-center gap-1">
                    <Link
                      href={`/dashboard/pages/${page.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {pagesHost}/{page.slug}/
                    </Link>
                    {isLive && <CopyButton text={publicUrl} label="Copy public address" />}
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
    </>
  );
}
