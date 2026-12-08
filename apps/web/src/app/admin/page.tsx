import { Suspense } from "react";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: "Admin · quick-page" };

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <AdminHome />
      </Suspense>
    </main>
  );
}

async function AdminHome() {
  await requireAdmin();
  return (
    <>
      <h1 className="text-2xl font-semibold">Review queue</h1>
      <p>Pages waiting for approval will appear here (Phase 7).</p>
    </>
  );
}
