import Link from "next/link";
import { Suspense } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Dashboard · quick-page" };

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12">
      <h1 className="text-2xl font-semibold">Your pages</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <Account />
      </Suspense>
    </main>
  );
}

async function Account() {
  const user = await requireUser();
  return (
    <>
      <p className="text-neutral-600 dark:text-neutral-400">
        Signed in as {user.name} ({user.email})
      </p>
      <p>Uploading pages arrives in the next phase.</p>
      <div className="flex gap-3">
        {user.isAdmin && (
          <Link
            href="/admin"
            className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium dark:border-neutral-700"
          >
            Review queue
          </Link>
        )}
        <SignOutButton />
      </div>
    </>
  );
}
