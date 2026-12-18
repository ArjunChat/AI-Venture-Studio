# Architecture Decision Records

| # | Decision | Status |
|---|---|---|
| [001](001-dual-mode-database.md) | Embedded PGlite locally, Supabase Postgres in deployment — same migrations | Accepted |
| [002](002-rls-via-role-switching.md) | Enforce RLS on every request by switching to the `authenticated` role with JWT claims | Accepted |
| [003](003-dynamic-rendering.md) | All authenticated pages render dynamically; `cacheComponents` off | Accepted |
| [004](004-local-auth-fallback.md) | Local email/password auth when Supabase Auth is not configured | Accepted |
| [005](005-agents-dry-run-only.md) | Agents are registered and dry-runnable only; no model calls in Phase 1 | Accepted (extended by 007) |
| [006](006-api-auth-and-csrf.md) | API: bearer tokens with separate audience; Origin check for cookie writes | Accepted |
| [007](007-ai-spending-preflight.md) | Paid AI is $0 until authorized; pre-flight before every live call; owner-only loosening | Accepted |
| [008](008-funding-intelligence-honesty.md) | Funding Intelligence records verified facts only and never applies | Accepted |
| [009](009-unincorporated-entity-model.md) | Explicit legal-entity model; no corporate structure assumed | Accepted |
| [010](010-rule-based-agent-mode.md) | Labelled rule-based agent mode ($0, no model); phone bundle frozen, later migrations via the runner | Accepted |
| [011](011-gtm-planning-not-execution.md) | GTM & revenue: basis on every finding, computed projections with missing inputs, DB-enforced approvals, draft-only commissions | Accepted |
| [012](012-venture-execution-rule-based-and-gated.md) | Venture execution: rule-based agents, versioned append-only outputs, structured artifacts instead of fake builds, attestation + approval for launch readiness, explicit job orchestration | Accepted |
| [013](013-execution-infrastructure.md) | Execution infrastructure: verified namespace sandbox (docker unverified, simulated tests-only), separate DB-locked worker with leases/backoff/dead letters, enforcement decision before every execution, names-only env vars, unknown costs stay unknown | Accepted |
| [014](014-intelligence-engine.md) | Intelligence engine: provider-independent research stages, labelled simulated/internal/listed-URL modes (no search API), findings never verified facts, research on the worker, advisory recommendations with DB-enforced approval for consequential decisions, null-not-guess portfolio, scoped learning | Accepted |
| [015](015-agent-operating-system.md) | Agent operating system: one pure runtime with a 13-step contract, agents as profiles, typed tool registry (external tools never run), DB-enforced narrowing delegation (subset grants, budget, depth ≤ 3, loop guard), conflicts and unmet criteria escalate to people, $0 CHECKed, versioned agent configs | Accepted |
