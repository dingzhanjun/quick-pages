import "server-only";
import { PgBoss } from "pg-boss";
import { env } from "@/lib/env";

export const PROCESS_DEPLOY = "process-deploy";
export const PROCESS_DEPLOY_RETRY_LIMIT = 3;
export const CLEANUP = "cleanup";

export interface ProcessDeployJob {
  deployId: string;
}

// One instance per server process; survives dev hot reloads.
const globalForBoss = globalThis as unknown as { boss?: Promise<PgBoss> };

/** Started pg-boss instance with our queues created. Used to both send and work jobs. */
export function getBoss(): Promise<PgBoss> {
  globalForBoss.boss ??= (async () => {
    const boss = new PgBoss(env().DATABASE_URL);
    boss.on("error", (error) => console.error("[jobs]", error));
    await boss.start();
    await boss.createQueue(PROCESS_DEPLOY, {
      retryLimit: PROCESS_DEPLOY_RETRY_LIMIT,
      retryDelay: 30,
      retryBackoff: true,
      expireInSeconds: 15 * 60,
    });
    // Hourly housekeeping (see jobs/cleanup.ts); pg-boss runs a schedule once across instances.
    await boss.createQueue(CLEANUP, { expireInSeconds: 30 * 60 });
    await boss.schedule(CLEANUP, "17 * * * *");
    return boss;
  })().catch((error) => {
    globalForBoss.boss = undefined;
    throw error;
  });
  return globalForBoss.boss;
}

export async function enqueueProcessDeploy(deployId: string): Promise<void> {
  const boss = await getBoss();
  await boss.send(PROCESS_DEPLOY, { deployId } satisfies ProcessDeployJob, {
    singletonKey: deployId,
  });
}
