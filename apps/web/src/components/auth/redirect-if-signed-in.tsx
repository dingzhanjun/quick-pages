import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

/**
 * Sends visitors who are already signed in to their pages. Checks the real session (not just the
 * cookie), so an expired session can't bounce between here and the dashboard. Reads request
 * headers: render it inside <Suspense>.
 */
export async function RedirectIfSignedIn() {
  if (await getSession()) redirect("/dashboard");
  return null;
}
