import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "./auth";

/** The current session, or null. Reads request headers, so call it inside <Suspense>. */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** The signed-in user; redirects to sign-in otherwise. */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session.user;
}

/** The signed-in admin; anyone else gets a 404 so the admin area isn't advertised. */
export async function requireAdmin() {
  const user = await requireUser();
  if (!user.isAdmin) notFound();
  return user;
}
