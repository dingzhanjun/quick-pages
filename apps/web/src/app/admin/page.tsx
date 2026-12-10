import { asc, eq } from "drizzle-orm";
import { Suspense } from "react";
import type { SanitizerReport } from "@quick-page/zip";
import { ActionButton, ReasonForm } from "@/components/admin/forms";
import { ReportView } from "@/components/pages/report";
import { db } from "@/db";
import { deploys } from "@/db/schema";
import { isPlatformAdmin } from "@/lib/admins";
import { env } from "@/lib/env";
import { requireAdmin } from "@/lib/session";
import { approve, reject, suspend } from "./actions";

export const metadata = { title: "Review queue · levrapage" };

export default function AdminPage() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <ReviewQueue />
    </Suspense>
  );
}

async function ReviewQueue() {
  await requireAdmin();
  const queue = await db.query.deploys.findMany({
    where: eq(deploys.status, "pending_review"),
    orderBy: asc(deploys.createdAt),
    with: { page: { with: { owner: true } } },
  });
  const pagesHost = env().PAGES_URL.replace(/^https?:\/\//, "");

  return (
    <>
      <h1 className="text-2xl font-semibold">Review queue ({queue.length})</h1>
      {queue.length === 0 && (
        <p className="text-neutral-600 dark:text-neutral-400">Nothing is waiting for review.</p>
      )}
      <ul className="flex flex-col gap-6">
        {queue.map((deploy) => {
          const { page } = deploy;
          const isUpdate = page.status === "live";
          const isRename = deploy.slug !== page.slug;
          return (
            <li
              key={deploy.id}
              className="flex flex-col gap-4 rounded-md border border-neutral-200 p-4 dark:border-neutral-800"
            >
              <div className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold break-all">
                  {pagesHost}/{deploy.slug}/
                </h2>
                <p className="text-sm text-neutral-500">
                  {isUpdate ? "Update to a live page" : "New page"}
                  {isRename && ` · rename from “${page.slug}”`} · {page.owner.email} · uploaded{" "}
                  {deploy.createdAt.toUTCString()} · {deploy.fileCount} files
                </p>
                <p className="whitespace-pre-wrap">{page.description}</p>
                {page.ogDescription && (
                  <p className="text-sm">
                    <span className="text-neutral-500">Link preview description: </span>
                    {page.ogDescription}
                  </p>
                )}
              </div>
              <a
                href={`/preview/${deploy.id}`}
                target="_blank"
                rel="noreferrer"
                className="text-sm underline"
              >
                Open preview
              </a>
              {deploy.sanitizerReport != null && (
                <ReportView report={deploy.sanitizerReport as SanitizerReport} />
              )}
              <div className="flex flex-col gap-3">
                <ActionButton action={approve.bind(null, deploy.id)} label="Approve and publish" />
                <ReasonForm
                  action={reject.bind(null, deploy.id)}
                  label="Reject"
                  placeholder="What needs to change before this can be approved?"
                />
                {!isPlatformAdmin(page.owner) && (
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
