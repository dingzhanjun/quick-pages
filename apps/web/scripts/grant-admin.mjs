// Usage: pnpm --filter @quick-page/web admin:grant <email> [--revoke]
// The user must already exist (sign up first).
import postgres from "postgres";

const [email, flag] = process.argv.slice(2);
if (!email) {
  console.error("Usage: admin:grant <email> [--revoke]");
  process.exit(1);
}
try {
  process.loadEnvFile(".env");
} catch {
  // Fall back to the real environment.
}
const sql = postgres(process.env.DATABASE_URL);
const isAdmin = flag !== "--revoke";
const rows =
  await sql`update "user" set is_admin = ${isAdmin}, updated_at = now() where lower(email) = lower(${email}) returning email`;
await sql.end();
if (rows.length === 0) {
  console.error(`No user with email ${email}. Sign up first.`);
  process.exit(1);
}
console.log(`${rows[0].email} is ${isAdmin ? "now" : "no longer"} an admin.`);
