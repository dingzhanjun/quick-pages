import { connection } from "next/server";
import { Suspense } from "react";
import { ReportForm } from "@/components/report-form";
import { env } from "@/lib/env";

export const metadata = { title: "Report a page · quick-page" };

export default function ReportPage({ searchParams }: PageProps<"/report">) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-4 py-12">
      <h1 className="text-2xl font-semibold">Report a page</h1>
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        Tell us if a page hosted on quick-page is harmful, misleading or breaks the law. Every
        report is reviewed.
      </p>
      <Suspense fallback={<p>Loading…</p>}>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/report">["searchParams"] }) {
  await connection();
  const page = (await searchParams).page;
  const slug = typeof page === "string" ? page.slice(0, 60) : "";
  return <ReportForm slug={slug} turnstileSiteKey={env().TURNSTILE_SITE_KEY ?? null} />;
}
