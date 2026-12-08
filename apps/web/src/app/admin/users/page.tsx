import { desc, isNotNull } from "drizzle-orm";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/forms";
import { db } from "@/db";
import { user } from "@/db/schema";
import { requireAdmin } from "@/lib/session";
import { unsuspend } from "../actions";

export const metadata = { title: "Suspended accounts · quick-page" };

export default function UsersPage() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <SuspendedUsers />
    </Suspense>
  );
}

async function SuspendedUsers() {
  await requireAdmin();
  const rows = await db.query.user.findMany({
    where: isNotNull(user.suspendedAt),
    orderBy: desc(user.suspendedAt),
  });
  return (
    <>
      <h1 className="text-2xl font-semibold">Suspended accounts ({rows.length})</h1>
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        Lifting a suspension lets the account sign in again. Pages that were taken down stay down.
      </p>
      <ul className="flex flex-col gap-3">
        {rows.map((u) => (
          <li
            key={u.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-neutral-200 p-3 dark:border-neutral-800"
          >
            <span>
              {u.name} ({u.email}) · since {u.suspendedAt?.toUTCString()}
            </span>
            <ActionButton
              action={unsuspend.bind(null, u.id)}
              label="Lift suspension"
              variant="secondary"
            />
          </li>
        ))}
      </ul>
    </>
  );
}
