import "server-only";
import {
  CLEANUP,
  getBoss,
  PROCESS_DEPLOY,
  PROCESS_DEPLOY_RETRY_LIMIT,
  type ProcessDeployJob,
} from "./boss";
import { runCleanup } from "./cleanup";
import { processDeploy } from "./process-deploy";

/** Starts the job workers. Called once per server process from instrumentation.ts. */
export async function startJobWorkers(): Promise<void> {
  const boss = await getBoss();
  await boss.work<ProcessDeployJob>(PROCESS_DEPLOY, async ([job]) => {
    if (!job) return;
    await processDeploy(job.data.deployId, job.retryCount >= PROCESS_DEPLOY_RETRY_LIMIT);
  });
  await boss.work(CLEANUP, async () => {
    await runCleanup();
  });
  console.info("[jobs] workers started");
}
