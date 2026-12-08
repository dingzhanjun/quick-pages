import { connection, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { isSlugTaken } from "@/lib/pages";
import { slugSchema } from "@/lib/page-input";

/** Live availability check for the slug field on the upload form. */
export async function GET(request: NextRequest) {
  await connection();
  if (!(await getSession())) return Response.json({ error: "Sign in first" }, { status: 401 });
  const parsed = slugSchema.safeParse(request.nextUrl.searchParams.get("slug") ?? "");
  if (!parsed.success) {
    return Response.json({ available: false, error: parsed.error.issues[0]?.message });
  }
  const taken = await isSlugTaken(parsed.data);
  return Response.json({
    available: !taken,
    slug: parsed.data,
    error: taken ? "That address is already taken" : undefined,
  });
}
