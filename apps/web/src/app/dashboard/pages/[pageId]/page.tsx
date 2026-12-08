import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import type { SanitizerReport } from "@quick-page/zip";
import { NewVersionForm } from "@/components/pages/new-version-form";
import { ReportView } from "@/components/pages/report";
import {
  DeleteForm,
  LifetimeForm,
  PasswordForm,
  RenameForm,
} from "@/components/pages/settings-forms";
import { db } from "@/db";
import { deploys } from "@/db/schema";
import { env } from "@/lib/env";
import { describeStatus } from "@/lib/page-status";
import { findOwnedPage } from "@/lib/pages";
import { requireUser } from "@/lib/session";
import { UPLOAD_LIMITS } from "@/lib/upload-limits";
import {
  deletePage,
  removePagePassword,
  requestRename,
  setPageLifetime,
  setPagePassword,
} from "./actions";

export const metadata = { title: "Page settings · quick-page" };

export default function PageDetailPage({ params }: PageProps<"/dashboard/pages/[pageId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-12">
      <Link href="/dashboard" className="text-sm underline">
        ← Your pages
      </Link>
      <Suspense fallback={<p>Loading…</p>}>
        <PageDetail params={params} />
      </Suspense>
    </main>
  );
}

async function PageDetail({ params }: { params: Promise<{ pageId: string }> }) {
  const { pageId } = await params;
  const user = await requireUser();
  const page = await findOwnedPage(pageId, user.id);
  if (!page) notFound();

  const history = await db.query.deploys.findMany({
    where: eq(deploys.pageId, page.id),
    orderBy: desc(deploys.createdAt),
    limit: 10,
  });
  const latest = history[0];
  const status = describeStatus(page, latest);
  const pagesUrl = env().PAGES_URL;
  const pagesHost = pagesUrl.replace(/^https?:\/\//, "");
  const maxZipMb = Math.round(UPLOAD_LIMITS.maxCompressedBytes / 1024 / 1024);
  const removed = page.status === "taken_down";

  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold break-all">
          {pagesHost}/{page.slug}/
        </h1>
        <p
          className={
            status.tone === "error"
              ? "text-red-600 dark:text-red-400"
              : "text-neutral-600 dark:text-neutral-400"
          }
        >
          {status.label}
        </p>
        {status.detail && <p className="text-sm text-red-700 dark:text-red-300">{status.detail}</p>}
        <div className="flex flex-wrap gap-4 text-sm">
          {page.status === "live" && (
            <a
              href={`${pagesUrl}/${page.slug}/`}
              className="underline"
              target="_blank"
              rel="noreferrer"
            >
              Open live page
            </a>
          )}
          {latest?.status === "pending_review" && (
            <a
              href={`/preview/${latest.id}`}
              className="underline"
              target="_blank"
              rel="noreferrer"
            >
              Preview version waiting for approval
            </a>
          )}
          {page.expiresAt && page.status === "live" && (
            <span className="text-neutral-500">Online until {page.expiresAt.toUTCString()}</span>
          )}
        </div>
      </header>

      {latest?.sanitizerReport != null && (
        <Section title="What we changed in your latest upload">
          <ReportView report={latest.sanitizerReport as SanitizerReport} />
        </Section>
      )}

      {!removed && (
        <>
          <Section title="Upload a new version">
            <NewVersionForm pageId={page.id} description={page.description} maxZipMb={maxZipMb} />
          </Section>
          <Section title="Password">
            <PasswordForm
              hasPassword={Boolean(page.passwordHash)}
              setAction={setPagePassword.bind(null, page.id)}
              removeAction={removePagePassword.bind(null, page.id)}
            />
          </Section>
          <Section title="How long it stays online">
            <LifetimeForm lifetime={page.lifetime} action={setPageLifetime.bind(null, page.id)} />
          </Section>
          <Section title="Change address">
            <RenameForm pagesHost={pagesHost} action={requestRename.bind(null, page.id)} />
          </Section>
        </>
      )}

      <Section title="History">
        <ul className="flex flex-col gap-1 text-sm">
          {history.map((d) => (
            <li key={d.id} className="flex flex-wrap justify-between gap-2">
              <span className="break-all">
                {d.originalFilename}
                {d.slug !== page.slug && ` → ${d.slug}`}
              </span>
              <span className="text-neutral-500">
                {d.status.replace("_", " ")} · {d.createdAt.toUTCString()}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Delete page">
        <DeleteForm slug={page.slug} action={deletePage.bind(null, page.id)} />
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-neutral-200 pt-6 dark:border-neutral-800">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}
