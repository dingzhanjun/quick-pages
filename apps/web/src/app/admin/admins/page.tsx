import { Suspense } from "react";
import { AdminsManager } from "@/components/admin/admins-manager";
import { isListedAdmin, listAdmins } from "@/lib/admins";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: "Admins · quick-page" };

export default function AdminsPage() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Admins />
    </Suspense>
  );
}

async function Admins() {
  const me = await requireAdmin();
  const admins = await listAdmins();

  return (
    <>
      <h1 className="text-2xl font-semibold">Admins ({admins.length})</h1>
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        Admins review and publish pages, handle reports and manage other admins. Addresses listed in
        the <code>ADMIN_EMAILS</code> setting are always admins once confirmed; change those in the
        server configuration.
      </p>
      <AdminsManager
        admins={admins.map((admin) => ({
          id: admin.id,
          name: admin.name,
          email: admin.email,
          listed: isListedAdmin(admin),
          promoted: admin.isAdmin,
          isMe: admin.id === me.id,
        }))}
      />
    </>
  );
}
