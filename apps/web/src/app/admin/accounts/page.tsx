import { and, count, desc, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import Link from "next/link";
import { Suspense } from "react";
import { ActionButton, ReasonForm } from "@/components/admin/forms";
import { db } from "@/db";
import { pages, user } from "@/db/schema";
import { isPlatformAdmin } from "@/lib/admins";
import { requireAdmin } from "@/lib/session";
import { suspend, unsuspend } from "../actions";

export const metadata = { title: "Accounts · quick-page" };

const PAGE_SIZE = 200;
const STATUSES = { normal: "Normal", suspended: "Suspended" } as const;
type Status = keyof typeof STATUSES;

export default function AccountsPage({ searchParams }: PageProps<"/admin/accounts">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Accounts searchParams={searchParams} />
    </Suspense>
  );
}

async function Accounts({
  searchParams,
}: {
  searchParams: PageProps<"/admin/accounts">["searchParams"];
}) {
  const me = await requireAdmin();
  const requested = (await searchParams).status;
  const status: Status = requested === "suspended" ? "suspended" : "normal";
  const statusFilter =
    status === "suspended" ? isNotNull(user.suspendedAt) : isNull(user.suspendedAt);

  const [totals, accounts] = await Promise.all([
    db
      .select({ suspended: isNotNull(user.suspendedAt), n: count() })
      .from(user)
      .groupBy(isNotNull(user.suspendedAt)),
    db.query.user.findMany({
      where: statusFilter,
      orderBy: status === "suspended" ? desc(user.suspendedAt) : desc(user.createdAt),
      limit: PAGE_SIZE,
    }),
  ]);
  const totalFor = (s: Status) => totals.find((t) => t.suspended === (s === "suspended"))?.n ?? 0;

  // Pages each account currently has (taken-down pages excluded, as in the page limit).
  const pageCounts = new Map(
    accounts.length === 0
      ? []
      : (
          await db
            .select({ ownerId: pages.ownerId, n: count() })
            .from(pages)
            .where(
              and(
                inArray(
                  pages.ownerId,
                  accounts.map((a) => a.id),
                ),
                ne(pages.status, "taken_down"),
              ),
            )
            .groupBy(pages.ownerId)
        ).map((row) => [row.ownerId, row.n]),
  );

  return (
    <>
      <h1 className="text-2xl font-semibold">Accounts</h1>
      <nav className="flex gap-2 text-sm" aria-label="Filter by status">
        {(Object.keys(STATUSES) as Status[]).map((s) => (
          <Link
            key={s}
            href={`/admin/accounts?status=${s}`}
            aria-current={s === status ? "page" : undefined}
            className={`rounded-md border px-3 py-1.5 ${
              s === status
                ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
                : "border-neutral-300 dark:border-neutral-700"
            }`}
          >
            {STATUSES[s]} ({totalFor(s)})
          </Link>
        ))}
      </nav>

      {accounts.length === 0 && (
        <p className="text-neutral-600 dark:text-neutral-400">
          No {STATUSES[status].toLowerCase()} accounts.
        </p>
      )}
      {totalFor(status) > PAGE_SIZE && (
        <p className="text-sm text-neutral-500">
          Showing the {PAGE_SIZE} most recent of {totalFor(status)}.
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {accounts.map((account) => {
          const admin = isPlatformAdmin(account);
          const badges = [
            admin && "admin",
            !account.emailVerified && "email not confirmed",
            account.suspendedAt && `suspended ${account.suspendedAt.toUTCString()}`,
            account.id === me.id && "you",
          ].filter(Boolean);
          return (
            <li
              key={account.id}
              className="flex flex-col gap-3 rounded-md border border-neutral-200 p-4 dark:border-neutral-800"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium break-all">
                  {account.name} ({account.email})
                </span>
                <span className="text-xs text-neutral-500">{badges.join(" · ")}</span>
              </div>
              <p className="text-sm text-neutral-500">
                Joined {account.createdAt.toUTCString()} · {pageCounts.get(account.id) ?? 0} pages
              </p>
              {status === "suspended" ? (
                <ActionButton
                  action={unsuspend.bind(null, account.id)}
                  label="Lift suspension"
                  variant="secondary"
                />
              ) : (
                !admin && (
                  <ReasonForm
                    action={suspend.bind(null, account.id)}
                    label="Suspend"
                    placeholder="Why is this account being suspended?"
                    danger
                  />
                )
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
