import { desc } from "drizzle-orm";
import { Suspense } from "react";
import { ActionButton, ReasonForm } from "@/components/admin/forms";
import { db } from "@/db";
import { reports } from "@/db/schema";
import { isPlatformAdmin } from "@/lib/admins";
import { env } from "@/lib/env";
import { requireAdmin } from "@/lib/session";
import { dismissReport, suspend, takeDown } from "../actions";

export const metadata = { title: "Reports · quick-page" };

export default function ReportsPage() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <ReportsInbox />
    </Suspense>
  );
}

async function ReportsInbox() {
  await requireAdmin();
  const rows = await db.query.reports.findMany({
    orderBy: desc(reports.createdAt),
    limit: 200,
    with: { page: { with: { owner: true } } },
  });
  const pagesUrl = env().PAGES_URL;

  return (
    <>
      <h1 className="text-2xl font-semibold">Reports ({rows.length})</h1>
      {rows.length === 0 && (
        <p className="text-neutral-600 dark:text-neutral-400">No open reports.</p>
      )}
      <ul className="flex flex-col gap-6">
        {rows.map((report) => {
          const { page } = report;
          const down = page.status === "taken_down";
          return (
            <li
              key={report.id}
              className="flex flex-col gap-3 rounded-md border border-neutral-200 p-4 dark:border-neutral-800"
            >
              <div className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold break-all">
                  {down ? (
                    `${page.slug} (taken down)`
                  ) : (
                    <a
                      href={`${pagesUrl}/${page.slug}/`}
                      target="_blank"
                      rel="noreferrer"
                      className="underline"
                    >
                      {page.slug}
                    </a>
                  )}
                </h2>
                <p className="text-sm text-neutral-500">
                  Owner {page.owner.email}
                  {page.owner.suspendedAt && " (suspended)"} · reported{" "}
                  {report.createdAt.toUTCString()}
                  {report.reporterEmail && ` by ${report.reporterEmail}`}
                </p>
                <p className="whitespace-pre-wrap">{report.reason}</p>
              </div>
              <div className="flex flex-col gap-3">
                <ActionButton
                  action={dismissReport.bind(null, report.id)}
                  label="Dismiss report"
                  variant="secondary"
                />
                {!down && (
                  <ReasonForm
                    action={takeDown.bind(null, page.id)}
                    label="Take down page"
                    placeholder="Why is this page being removed?"
                    danger
                  />
                )}
                {!isPlatformAdmin(page.owner) && !page.owner.suspendedAt && (
                  <ReasonForm
                    action={suspend.bind(null, page.ownerId)}
                    label="Suspend owner"
                    placeholder="Why is this account being suspended?"
                    danger
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
