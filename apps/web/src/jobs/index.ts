import "server-only";
import { getBoss, PROCESS_DEPLOY, PROCESS_DEPLOY_RETRY_LIMIT, type ProcessDeployJob } from "./boss";
import { processDeploy } from "./process-deploy";

/** Starts the job workers. Called once per server process from instrumentation.ts. */
export async function startJobWorkers(): Promise<void> {
  const boss = await getBoss();
  await boss.work<ProcessDeployJob>(PROCESS_DEPLOY, async ([job]) => {
    if (!job) return;
    await processDeploy(job.data.deployId, job.retryCount >= PROCESS_DEPLOY_RETRY_LIMIT);
  });
  console.info("[jobs] workers started");
}
