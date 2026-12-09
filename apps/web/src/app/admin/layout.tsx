import Link from "next/link";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-12">
      <nav className="flex flex-wrap gap-4 text-sm">
        <Link href="/dashboard" className="underline">
          ← Dashboard
        </Link>
        <Link href="/admin" className="underline">
          Review queue
        </Link>
        <Link href="/admin/reports" className="underline">
          Reports
        </Link>
        <Link href="/admin/users" className="underline">
          Suspended accounts
        </Link>
        <Link href="/admin/admins" className="underline">
          Admins
        </Link>
      </nav>
      {children}
    </main>
  );
}
