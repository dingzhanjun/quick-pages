import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";

// Liveness + database check for the VPS deploy / uptime monitoring.
export async function GET() {
  await connection();
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false, error: "database unavailable" }, { status: 503 });
  }
}
