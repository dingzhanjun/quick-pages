import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { UploadForm } from "@/components/pages/upload-form";
import { Alert } from "@/components/ui";
import { checkPageLimit } from "@/lib/quotas";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/session";
import { UPLOAD_LIMITS } from "@/lib/upload-limits";

export const metadata = { title: "New page · quick-page" };

export default function NewPagePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-12">
      <Link href="/dashboard" className="text-sm underline">
        ← Your pages
      </Link>
      <h1 className="text-2xl font-semibold">Upload a new page</h1>
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        Every page is reviewed before it goes live. You&apos;ll see the status on your dashboard.
      </p>
      <Suspense fallback={<p>Loading…</p>}>
        <Form />
      </Suspense>
    </main>
  );
}

async function Form() {
  await connection();
  const user = await requireUser();
  const limitError = await checkPageLimit(user);
  if (limitError) return <Alert tone="error">{limitError}</Alert>;
  const maxZipMb = Math.round(UPLOAD_LIMITS.maxCompressedBytes / 1024 / 1024);
  return <UploadForm pagesUrl={env().PAGES_URL} maxZipMb={maxZipMb} />;
}
