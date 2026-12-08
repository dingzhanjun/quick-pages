// Usage: pnpm --filter @quick-page/web jobs:cleanup
// Queues the hourly cleanup job to run now. The running app (dev or production) picks it up.
import { PgBoss } from "pg-boss";

try {
  process.loadEnvFile(".env");
} catch {
  // Fall back to the real environment.
}
const boss = new PgBoss(process.env.DATABASE_URL);
await boss.start();
const id = await boss.send("cleanup", {});
await boss.stop();
console.log(
  id ? `Cleanup queued (job ${id}). Watch the app log for "[cleanup]".` : "Cleanup was not queued.",
);
