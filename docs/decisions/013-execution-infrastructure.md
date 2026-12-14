# ADR-013: Execution infrastructure — real sandbox, database-locked worker, enforcement before execution

**Status:** Accepted · 2026-12-14

## Context
Phase 3.5 asks for autonomous execution infrastructure: a sandboxed build runner, a background agent orchestrator, venture project workspaces, observability, a quality framework, and enforcement before any execution. The constraints still hold: $0 AI, no paid model calls, no deployment, no external actions, no secrets exposed, the 8 phone SQL parts unchanged, no live migrations, and no untrusted generated code on the main application server. The spec says to use real container infrastructure where it exists, and otherwise to build the interface with simulated tests that are clearly labelled as simulated.

## Decision
1. **Sandbox providers behind one interface.** `SandboxProvider.run(workspace, command, limits, signal)`.
   - **`namespace` (real, verified here).** Linux `unshare` creates new network, mount and PID namespaces; there is no network interface but loopback. tmpfs hides `/home`, `/root`, `/tmp`, `/var/tmp`, `/run`, `/srv`, the app directory and the sandbox root. Only the run's workspace is bind-mounted, at `/mnt/work`. `setpriv` switches to a random unprivileged uid (610000–619999), clears groups, sets no-new-privs and drops every capability. `prlimit` caps address space, CPU, process count and file size, and disables core dumps. The environment is built from scratch, so no app or Supabase secrets reach it. The whole process group is killed at the timeout. Output is capped and secret-scanned. `detect()` runs a 5-check self-test before the provider is used.
   - **`docker`.** Builds the argv: `--network none`, read-only root, cap-drop ALL, memory/CPU/pids limits. There is no Docker daemon here, so this provider is **unverified** and refuses to run unless the operator sets `SANDBOX_DOCKER_VERIFIED=1`.
   - **`simulated`.** Only allowed when `NODE_ENV=test`. Its runs are stored with `executed = false` and provider `simulated`; a DB CHECK forbids `executed = true` for it, and the UI labels such runs "SIMULATED — nothing was executed".
   - **None available.** The build run is `refused` with the reason. No result is faked.
2. **Only allow-listed commands.** The planner emits presets: a `node --check` syntax check and `node --test`. Commands never come from generated content. There is no shell and no package install, and the only runnable code is the zero-dependency scaffold.
3. **Workers are a separate process** (`npm run worker`, needs `DATABASE_URL`), never part of a web request.
   - **Claiming.** `UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED LIMIT 1) AND state = 'ready'`, plus a per-organization cap. Two workers can never claim the same job; this was tested with 8 concurrent claimers, and with 12 PostgreSQL connections where `TEST_DATABASE_URL` is set.
   - **Leases.** Leases are renewed by heartbeat. Finishing is fenced on `locked_by` and `state = 'running'`, so a worker that lost its lease cannot overwrite the job.
   - **Recovery and retries.** Stale leases are recovered to `retry_scheduled` with exponential backoff, or to `dead_letter` once attempts are used up. Dependants of a dead-lettered job are blocked.
   - **Shutdown and cancellation.** Graceful shutdown releases in-flight jobs without using up an attempt. A person can cancel a running job; the worker's heartbeat notices and aborts the sandbox.
   - Each job runs as its creator's **current** membership. RLS applies, and a removed member's queued jobs are refused.
4. **Enforcement before every execution.** `decideExecution` checks, in order:
   - permissions;
   - venture and organization boundaries;
   - budget: `live_model` is always refused; the model-provider registry is empty and inactive;
   - limits: concurrency, and 50 sandbox runs a day;
   - approval;
   - for builds, a verified sandbox.

   It writes an append-only `execution_decisions` row and an audit log entry. In-request pipelines go through the same check.
5. **Workspaces are per venture.** Source files are the stored artifacts, scoped by `(venture_id, organization_id)`. Each run gets a fresh directory `SANDBOX_ROOT/runs/<uuid>` (mode 700, files 600, symlink-safe), which is deleted afterwards. Environment variables are stored as **names only**; a `value` field is rejected, and the table has no value column.
6. **Observability without false certainty.** Attempts are append-only `job_attempts` rows. Cost is `no_model_call`, `known` or `unknown`; an unknown cost is stored as NULL, never as 0. Tokens are shown only when every attempt reported them. The dashboard states that a completed job is not a business outcome.
7. **Quality.** There are 8 dimensions. Evaluations are rule-based and always start as `pending_review`. Only a signed-in person can review one (DB-enforced `reviewed_by = auth.uid()`), and a note is required unless accepting. `agent_live` evaluations cannot be created by end users.
8. **Runner-only migration** `20261217000100_execution_infrastructure`. The phone bundle stays frozen.

## Consequences
- Generated scaffold tests really run in an isolated sandbox on a machine that supports user namespaces and root (or CAP_SYS_ADMIN) for the worker. Elsewhere the worker reports the sandbox as unavailable and refuses build runs.
- Vercel and other serverless hosts cannot run the worker. It needs a long-running Linux host, which is an owner decision and is not provisioned.
- A passing run means the scaffold's tests passed. It is not evidence that the product works for customers.
