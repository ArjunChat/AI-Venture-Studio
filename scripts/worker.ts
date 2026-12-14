/**
 * VentureOS background worker — a separate, long-running process.
 *
 *   DATABASE_URL=postgres://… npm run worker
 *
 * Never runs inside a web request or a serverless function. It claims jobs
 * queued with dispatch "worker" (background pipelines and sandbox build
 * runs), enforces permissions, organization boundaries, budget, limits and
 * approvals before each one, and records every decision and attempt.
 *
 * Requirements:
 *  - A shared Postgres database (DATABASE_URL). The local PGlite database is a
 *    single-process file store and cannot be shared with the web app, so the
 *    worker refuses to start without DATABASE_URL.
 *  - For sandbox builds: Linux, root (CAP_SYS_ADMIN) and util-linux
 *    (unshare, setpriv, prlimit). The sandbox self-tests at start-up; without
 *    a verified sandbox, build runs are REFUSED with the reason — never faked.
 *    Pipeline steps (rule-based, no code execution) still run.
 *
 * Settings (environment): WORKER_CONCURRENCY, WORKER_POLL_MS, WORKER_LEASE_SECONDS,
 * WORKER_PER_ORG_CONCURRENCY, WORKER_SHUTDOWN_GRACE_MS, SANDBOX_PROVIDER
 * (auto|namespace|docker|none), SANDBOX_ROOT, SANDBOX_NODE_BIN, SANDBOX_HIDE_DIRS.
 * Stop with SIGTERM/SIGINT: in-flight jobs get the grace period, then are released.
 */
import "./load-env";
import { Worker } from "../src/lib/worker/worker";

const num = (k: string) => (process.env[k] ? Number(process.env[k]) : undefined);

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("The worker needs DATABASE_URL (a shared Postgres database). Local PGlite cannot be shared between processes.");
    process.exit(2);
  }
  const worker = new Worker({
    config: {
      concurrency: num("WORKER_CONCURRENCY"), pollIntervalMs: num("WORKER_POLL_MS"), leaseSeconds: num("WORKER_LEASE_SECONDS"),
      perOrgConcurrency: num("WORKER_PER_ORG_CONCURRENCY"), shutdownGraceMs: num("WORKER_SHUTDOWN_GRACE_MS"),
    },
  });
  let stopping = false;
  const shutdown = async (sig: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] ${sig} received: shutting down gracefully`);
    await worker.stop();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
  await worker.start();
}

main().catch((e) => {
  console.error(`[worker] failed to start: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
