import type { deploys, pages } from "@/db/schema";

type Deploy = typeof deploys.$inferSelect;

/** Owner-facing summary of where a page stands, based on its newest deploy. */
export function describeStatus(
  page: Pick<typeof pages.$inferSelect, "status" | "slug" | "expiresAt">,
  latest: Deploy | undefined,
): { label: string; detail?: string | null; tone?: "error" } {
  if (page.status === "taken_down") return { label: "Removed", tone: "error" };
  // The Worker stops serving at expiresAt; the hourly cleanup updates the status a little later.
  const expired =
    page.status === "expired" ||
    (page.status === "live" && page.expiresAt && page.expiresAt <= new Date());
  if (expired) return { label: "Expired", detail: "Upload a new version to put it online again." };
  const live = page.status === "live";
  const rename = latest && latest.slug !== page.slug ? ` (rename to “${latest.slug}”)` : "";
  switch (latest?.status) {
    case "processing":
    case "uploading":
      return { label: live ? `Live · processing update${rename}` : "Processing upload…" };
    case "pending_review":
      return {
        label: live
          ? `Live · update waiting for approval${rename}`
          : `Waiting for approval${rename}`,
      };
    case "failed":
      return {
        label: live ? "Live · update failed" : "Upload failed",
        detail: latest.failureReason,
        tone: "error",
      };
    case "rejected":
      return {
        label: live ? "Live · update not approved" : "Not approved",
        detail: latest.reviewNote,
        tone: "error",
      };
    default:
      return { label: live ? "Live" : "Pending" };
  }
}
