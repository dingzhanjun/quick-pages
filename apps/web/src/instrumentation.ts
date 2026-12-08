export async function register() {
  // Background jobs run inside the Next.js server process (single VPS; see PLAN.md).
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { startJobWorkers } = await import("./jobs");
    await startJobWorkers();
  }
}
