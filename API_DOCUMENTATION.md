# VentureOS — REST API (v1)

Base path: `/api/v1`. JSON only. Every response is `Cache-Control: no-store`.

The API uses the same service layer as the UI, so the same roles, validation, RLS, approval gate and audit logging apply.

## Conventions

**Success:**

```json
{ "data": ... }
```

**Error:**

```json
{ "error": { "code": "validation", "message": "Please correct the highlighted fields.", "fieldErrors": { "title": ["Title is required"] } } }
```

| HTTP | `code` | Meaning |
|---|---|---|
| 400 / 422 | `validation` | Invalid input (`fieldErrors`: field → messages) |
| 401 | `unauthenticated` | Missing, invalid or expired credentials |
| 403 | `forbidden` | Role too low, cross-site request, or no organization |
| 404 | `not_found` | Not found **or not visible to you** (RLS) |
| 409 | `conflict` | State conflict (e.g. approval already decided) |
| 415 | `validation` | Body is not `application/json` |
| 413 | `validation` | Body larger than 256 KB |
| 429 | `rate_limited` | 300 requests/min per user; token exchange 10 per 15 min per IP |
| 500 | `internal` | Unexpected error (details logged server-side only) |

Request bodies for POST must be `Content-Type: application/json`. Field names are camelCase. Dates are `YYYY-MM-DD`; timestamps are ISO-8601.

## Authentication

Use one of these:

1. **Bearer token**: `Authorization: Bearer <token>`.
   - In local-auth mode, get a token from `POST /api/v1/auth/token` (1-hour expiry, audience `ventureos-api`).
   - In Supabase mode, send a Supabase access token.
2. **Session cookie** (same-origin browser calls). Requests other than GET must send an `Origin` header whose host equals `Host`, otherwise the response is **403** (CSRF protection).

**Organization:** `X-Organization-Id: <uuid>` selects the org. Without it, the `vos_org` cookie or your first membership is used. You must be a member.

### `POST /auth/token` *(local auth mode only)*

```bash
curl -s localhost:3000/api/v1/auth/token -H 'content-type: application/json' \
  -d '{"email":"you@example.com","password":"…"}'
# { "data": { "token": "eyJ…", "tokenType": "Bearer", "expiresIn": 3600 } }
```

## Endpoints

| Method & path | Min role | Description |
|---|---|---|
| `GET /health` | — (public) | `{ status, database: "pglite"\|"postgres", authMode: "local"\|"supabase", time }`. Returns 503 if the DB is unreachable. |
| `POST /auth/token` | — | Exchange credentials for a bearer token (local mode) |
| `GET /opportunities` | viewer | List. Query: `q`, `stage`, `tag`, `categoryId`, `includeArchived=true`, `sort=updated\|created\|title\|score` |
| `POST /opportunities` | analyst | Create (body below). Returns the full record (201). |
| `GET /opportunities/{id}` | viewer | Full bundle: opportunity, notes, assumptions, competitors, evidence, scores + summary, approvals |
| `GET /evidence` | viewer | List. Query: `q`, `category`, `status`, `opportunityId` |
| `POST /evidence` | analyst | Create evidence |
| `GET /approvals` | viewer | List. Query: `status`, `opportunityId`, `ventureId` |
| `POST /approvals` | analyst | Request an approval (always created as `pending`) |
| `POST /approvals/{id}/decision` | admin | Decide a pending approval |
| `GET /agents` | viewer | Registry with `liveBlockers` (system prompts are **not** returned) |
| `POST /agents/{key}/preflight` | analyst | **Required before every live model call.** Body `{ inputTokens, maxOutputTokens?, runId? }` (`key` = agent key or id). Returns `{ decision: "allowed"\|"needs_approval"\|"blocked", blockers[], estimate: { inputTokens, outputTokens, totalTokens, costUsd\|null, isPaid }, agentId, agentKey }`. Audited. Pass `runId` of a run whose `external_spending` approval was approved. |
| `GET /ai-controls` | viewer | AI execution policy (emergency stop, paid budget, threshold, caps) and usage (paid spend this month, remaining, live runs and blocked pre-flights today) |
| `GET /agent-runs` | viewer | Run history. Query: `agentId`, `status`, `limit` |
| `POST /agent-runs` | analyst | Report a run executed by an external runtime |
| `GET /opportunities/{id}/intelligence` | viewer | Phase 2 bundle: latest evaluation and history, experiments, workflow progress, latest research run, capabilities |
| `POST /opportunities/{id}/evaluations` | analyst | Save a new evaluation version. Body: `{ businessModel, criteria: [{ criterion, score: 1–10\|null, rationale }], costEstimate?, notes? }`. The server computes weights, coverage, evidence quality and recommendation. |
| `GET /opportunities/{id}/experiments` | viewer | Validation experiments |
| `POST /opportunities/{id}/experiments` | analyst | Plan an experiment (always `planned`). Body: type, title, hypothesis, audience, method, resources, cost range, criteria, learning, next decision, `needsExternalContact`, `needsSpending`. |
| `PATCH /experiments/{id}` | analyst | Move through the lifecycle: `{ status, approvalId?, outcome?, results? }`. Outreach or spending needs an approved approval; results are attributed to the caller. |
| `POST /opportunities/{id}/research` | analyst | Run the Market Research Agent in **rule-based mode**: no model call, no web research, $0. Recorded as a `dry_run`. `?persist=0` returns the analysis without saving experiments or assumptions. |
| `POST /discovery` | analyst | Structure the caller's own observations into inbox opportunities with "not yet validated" problem hypotheses. Nothing is searched. |
| `GET /ventures/{id}/gtm` | viewer | Phase 2.1 GTM workspace: business model, customer profile + review, strategy + validation, funnel requirements, KPIs, channels (score, fit, flags, commission), partners (commission, draft proposal), revenue models with analysis, growth experiments (priority, approval requirement), growth profile, last agent runs |
| `PATCH /ventures/{id}/gtm` | analyst | Save any subset of the plan: `{ businessModel?, customer?, strategy?, funnel?, kpis? }` |
| `GET/POST /ventures/{id}/gtm/channels` | viewer / analyst | List / create-or-update one channel's assessment: `{ channel, scores: { reach…contribution_margin: 1–5 }, rationale?, estimatedCacUsd?, compensation?, status: idea\|assessing\|shortlisted\|paused\|rejected }` |
| `PATCH /gtm/channels/{id}` | analyst | `{ status, approvalId? }`. `approved`/`active` need an approved approval for the same venture. |
| `GET/POST /ventures/{id}/gtm/partners` | viewer / analyst | List / record a partner `{ name, partnerType, channel?, website?, audienceNotes?, compensation?, notes? }`. Nobody is contacted. |
| `PATCH /gtm/partners/{id}` | analyst | `{ status, approvalId? }`. Contact and agreement statuses need approved approvals. |
| `GET/POST /ventures/{id}/gtm/revenue-models` | viewer / analyst | List with analysis / create `{ name, modelType, horizonMonths, scenarios: { base, conservative?, optimistic? }, notes?, isPrimary? }`. Missing inputs are reported, never filled in. |
| `PUT /ventures/{id}/gtm/revenue-models/{modelId}` | analyst | Replace a model's inputs |
| `GET/POST /ventures/{id}/gtm/growth-experiments` | viewer / analyst | List / plan an experiment (hypothesis, segment, channel, design, budget range, expected outcome, success metrics, failure criteria, measurement days, next decision, impact, `needsExternalExecution`, `needsSpending`) |
| `PATCH /gtm/growth-experiments/{id}` | analyst | `{ status, approvalId?, outcome?, results? }` |
| `POST /gtm/approvals` | analyst | `{ kind: channel\|partner\|partner_agreement\|growth, id }`: requests the right approval type for the action and links it |
| `POST /ventures/{id}/gtm/agents/{key}` | analyst | Run a GTM agent (`customer_intelligence`, `gtm_strategy`, `gtm_research`, `financial_analysis`, `growth_experiments`) in **rule-based mode** ($0, no model, no web research). Optional body `{ persist: false }`. |
| `GET /portfolio/growth` | viewer | Portfolio growth comparison with the caveat and dimension rules. Allocates nothing. |
| `GET /opportunities/{id}/gtm-draft` | viewer | Rule-based GTM preview for an opportunity (not saved) |
| `GET /ventures/{id}/execution` | viewer | Phase 3 execution workspace: eligibility, blueprint (+ Markdown) and versions, deliverables, operations, project, tasks, artifacts, check runs, deployment readiness, launch assessment, launch approval, latest pipeline with events |
| `POST /ventures/{id}/blueprint` | analyst | New blueprint version. Optional body: `{ capabilities[], entities[], nonFunctional[], platforms[], risks[], launchMilestones[{ title, targetDate? }] }`; omitted, the previous inputs are reused |
| `POST /ventures/{id}/deliverables` | analyst | Generate the 11 product deliverables (new versions) from the latest blueprint |
| `GET /deliverables/{id}` · `POST /deliverables/{id}/accept` | viewer / analyst | One deliverable version / accept a draft in the caller's name |
| `POST /ventures/{id}/operations` | analyst | Draft the 7 operating documents |
| `POST /ventures/{id}/mvp` | analyst | Generate the implementation package (artifacts, tasks, static checks). Nothing is compiled or deployed |
| `POST /ventures/{id}/mvp/checks` | analyst | Re-run static checks on the current build |
| `POST /ventures/{id}/mvp/test-runs` | analyst | Record an external test run: `{ status: passed\|failed, externalRef? (https), notes? }` |
| `PATCH /tasks/{id}` | analyst | `{ status: todo\|in_progress\|blocked\|done\|cancelled, blockedReason? }`; `done` needs its dependencies done |
| `GET /artifacts/{id}` | viewer | Download one artifact as `text/plain` (attachment, `nosniff`, `X-Artifact-Sha256`) |
| `POST /ventures/{id}/launch` | analyst | Assess launch readiness (new version) |
| `POST /ventures/{id}/launch/attestations` | admin | `{ itemKey, status: completed\|not_applicable, note, evidenceUrl? }` in the caller's name |
| `POST /ventures/{id}/launch/approval` | analyst | Request a `product_launch` approval |
| `POST /ventures/{id}/pipelines` | analyst | Queue (and by default run) the pipeline: `{ executor?: rule_based\|live_model, approvalSteps?: string[], dispatch?: request\|worker, run?: boolean }`. `worker` pipelines are never run in the request. `live_model` is always refused under the $0 limit |
| `POST /pipelines/{id}/run` | analyst | Advance a pipeline (ready jobs and due retries, in dependency order) |
| `POST /jobs/{id}/retry` · `/cancel` · `/approval` | analyst | Re-queue a failed job / cancel it and its dependents / request the approval it waits for |
| `GET /operations` | viewer | Execution overview: totals, queue, failures/dead letters, agent metrics (unknown costs stay unknown), build runs, decisions; worker list for admins only |
| `GET /jobs/{id}` | viewer | Job detail: events, attempts, enforcement decisions, build run |
| `GET /ventures/{id}/workspace` | viewer | Workspace status: builds, tasks, env var names, build runs, evaluations, execution history |
| `GET /ventures/{id}/build-runs` · `POST` | viewer · analyst | List / queue a sandbox build run of the current build (202). Runs only on a worker; 422 if one is open or no runnable tests |
| `GET /build-runs/{id}` | viewer | Commands, exit codes, capped redacted output, test summary, quality evaluation |
| `GET /ventures/{id}/env-vars` · `POST` | viewer · analyst | Names only: `{ name, description?, required?, isSecret? }`; a `value` key is rejected (422) |
| `DELETE /env-vars/{id}` | admin | Remove a variable name |
| `GET /ventures/{id}/evaluations` · `POST` | viewer · analyst | List / create a rule-based evaluation `{ subjectType: deliverable\|blueprint, subjectId }` (starts pending review) |
| `POST /evaluations/{id}/review` | analyst | `{ decision: accepted\|needs_revision\|rejected, note? }` (note required unless accepted) |
| `GET /portfolio/execution` | viewer | Portfolio execution dashboard (stage, blockers, approvals, budget requirements). Allocates nothing |
| `GET /intelligence` | viewer | Intelligence dashboard: counts (real vs simulated findings), recent runs, candidates awaiting review, web-retrieval flag, external providers (`not_configured`) |
| `GET /intelligence/settings` · `PUT` | viewer · admin | `{ webRetrieval: boolean }`. Off by default; enables fetching of person-listed URLs only |
| `GET /research-runs` · `POST` | viewer · analyst | List / queue a run: `{ segment, mode?: simulated\|internal\|web, dimensions?: string[], hypotheses?: string[], seedUrls?: string[] (web only, ≤ 25 public URLs), knownCompetitors?, maxSources?, opportunityId?, ventureId?, idempotencyKey? }`. 202 when queued, 200 with the same `runId` for a repeated key. Web mode returns 422 unless an admin enabled it |
| `GET /research-runs/{id}` | viewer | Report: run (limitations, synthesis), sources (status, robots, HTTP status, sha256), findings (statement, quote, source URL/title, collected at, dimension, classification, stance, confidence, simulated, limitations), findings by dimension, candidates, jobs, recommendation, 12-step status |
| `POST /research-runs/{id}/cancel` | analyst | Cancel a queued or running run (cancels its jobs) |
| `POST /research-findings/{id}/promote` | analyst | `{ opportunityId? }`. Records a real, sourced finding as `unverified_claim` evidence (201). Simulated, unsourced or already promoted findings: 422 |
| `GET /research-candidates` · `POST /research-candidates/{id}/review` | viewer · admin | Query `status` (default `pending_review`, `all`). Review `{ decision: accepted\|rejected, note? }`; accepting creates an opportunity at the first stage |
| `GET /competitor-profiles` · `POST` | viewer · analyst | List / create `{ name, website?, description?, products?, targetCustomers?, pricing?, positioning?, channels?, strengths?, weaknesses?, complaints?, differentiation? }` (analysis fields). Duplicate names: 422 |
| `GET /competitor-profiles/{id}` · `PUT` | viewer · analyst | Profile with links and observations / replace the analysis |
| `POST /competitor-profiles/{id}/observations` | analyst | `{ kind: observed\|analysis, aspect, statement, sourceUrl? }`; `observed` needs `sourceUrl` |
| `POST /competitor-profiles/{id}/links` | analyst | `{ opportunityId \| ventureId, relationship?: direct\|indirect\|alternative\|status_quo }` |
| `GET /customer-problems` · `POST` | viewer · analyst | Query `subjectId`. Create `{ segment, description, personas?, frequency?, severity?, severityEvidence?, workaround?, existingSpend?, wtpEvidence?, alternatives?, evidenceQuality?, validationStatus?, opportunityId?, ventureId? }`; frequency/severity default `unknown` |
| `PUT /customer-problems/{id}` · `POST /customer-problems/{id}/links` | analyst | Replace a problem (validated/invalidated records the caller) / link `{ kind: opportunity\|venture\|experiment\|evidence\|finding, id }` |
| `GET /recommendations` · `POST` | viewer · analyst | Query `status`, `subjectId`. Generate `{ type: opportunity\|venture, id }` → pending recommendation with `decision`, `confidence`, `requiresApproval`, `explanation { summary, supporting, contradicting, assumptions, missing, risks, nextAction, limitations, rulesFired }`, `basis` (201). Supersedes the subject's pending one |
| `GET /recommendations/{id}` | viewer | One recommendation |
| `POST /recommendations/{id}/approval` | analyst | Open the approval a consequential decision (advance, build MVP, pivot, abandon) needs |
| `POST /recommendations/{id}/review` | admin | `{ decision: accepted\|rejected, note? }`. Consequential decisions need an approved approval first (422). Records a decision; executes nothing |
| `GET /portfolio-intelligence` · `PUT` | viewer · admin | Rows (8 criteria-based dimensions, validation quality, strategic fit, weighted score, confidence, risk-adjusted score; `null` when unknown) and advisory suggestions / `{ type, id, strategicFit: 1–10\|null, rationale? }` |
| `GET /insights` · `POST` | viewer · analyst | Lessons / record a draft `{ kind, title, body?, effect?: supports\|warns, tags?, opportunityId?, ventureId?, sourceUrl? }` |
| `PATCH /insights/{id}` · `POST /insights/harvest` | admin · analyst | `{ status?, scope?, cases? }` (`general` needs validated and cases ≥ 2) / draft lessons from finished experiments |
| `GET /agent-os` | viewer | Agent operating system: the 13 contract steps, tool registry (effect, required permissions, grantable), capability registry (tools, delegates, budget, criteria, tools *you* may grant) and per-agent health over 30 days, agent contracts. `modelCalls` and `aiCostUsd` come from the AI ledger (30 days; `aiCostUsd` is `null` when a cost is unknown) |
| `GET /agent-missions` · `POST` | viewer · analyst | List root missions (query `status`, `all=1` for delegated too) / queue `{ agentKey, objective, subject: "opportunity:<id>"\|"venture:<id>", tools?: string[], maxToolCalls?, idempotencyKey?, reasoningMode?: "deterministic"\|"model" }`. 202 when queued, 200 for a repeated key. External tools or tools outside the agent's capabilities or your role: 422 |
| `GET /agent-missions/{id}` | viewer | `{ mission, steps, children, jobs }`: contract terms, report, evaluation, follow-ups, escalation, the step trace and delegated missions |
| `POST /agent-missions/{id}/cancel` | analyst | Cancel a root mission, every mission it delegated and their queued jobs |
| `GET /ai` | viewer | AI Intelligence overview: providers (`configured`, endpoint host; never keys) with 15-minute health, catalog with admin prices, routing rule per task, usage limits, policy (budget, emergency stop), 30-day usage (`costUsd` is `null` when any cost is unknown), per-model stats, pending reviews, discovery connectors and job readiness, execution labels |
| `GET /ai/invocations` | viewer | The AI call ledger, newest first. Query `status` (reserved/succeeded/failed/refused/invalid_output), `missionId`, `limit` ≤ 200. Each row: task, purpose, provider, model, attempt, chain, tokens, `estimatedCostUsd`/`computedCostUsd`/`actualCostUsd`, `costStatus` (none/estimated/computed/actual/unknown), latency, error, evaluation and review status |
| `GET /ai/invocations/{id}` | viewer | `{ invocation, chain, evaluation }` with routing, pre-flight decision and the validated output (prompts are not stored) |
| `GET /ai/evaluations` | viewer | Quality evaluations (nine dimensions, grounding). Query `status` (pending_review/accepted/rejected) |
| `POST /ai/evaluations/{id}/review` | admin | `{ decision: "accepted"\|"rejected", note? }` (note ≥ 3 chars to reject). Final; recorded as you; audited. 422 when already reviewed |
| `GET /ai/routing?task=` · `PUT /ai/routing` | viewer · admin | What the router would pick now for a task (no call made) / save a rule `{ taskType, preferredModelId?, fallbackModelIds?, maxAttempts 1–4, timeoutMs, maxOutputTokens }` |
| `POST /ai/models` · `PUT`/`DELETE /ai/models/{id}` | admin | Catalog model `{ provider: openai\|anthropic\|openai_compatible, modelName, label, tier: small\|standard\|large, capabilities[], contextWindow, maxOutputTokens, latency, isLocal, enabled }`. Adding one spends nothing; it is refused until priced (Finance → model pricing) |
| `POST /ai/limits` · `DELETE /ai/limits/{id}` | admin | Usage limit `{ scope: organization\|venture\|agent\|mission, scopeId (not for organization), period: daily\|monthly\|total, maxCalls?, maxTokens?, maxCostUsd? }` (at least one) |
| `GET /discovery/overview` | viewer | Command-center state: `state` (monitoring / worker_stopped / no_sources / web_retrieval_off / stopped_emergency) and `stateText`; `worker.active` = live workers (heartbeat ≤ 90 s); sources with health; cycles with stage stats and job states; signals with separate metrics; recent items; candidates; competitor names; counts; connector registry (status, licence, terms, rate limits) |
| `GET /discovery/sources` · `POST` | viewer · admin | List / add `{ connectorId, label, terms?: string[], urls?: string[], forms?: string[], cadenceMinutes?, enabled? }`. Blocked, keyed, paid and unimplemented connectors: 422. Cadence is clamped to the connector's bounds |
| `PATCH`/`DELETE /discovery/sources/{id}` | admin | Update `{ label?, terms?, urls?, cadenceMinutes?, enabled?, resetHealth? }` / remove (refused while a cycle runs; items and evidence are kept) |
| `POST /discovery/sources/{id}/run` | analyst | Queue a cycle for the worker (202). Refused under emergency stop or with web retrieval off. Nothing is fetched in the request |
| `POST /discovery/cycles/{id}/cancel` | analyst | Cancel a queued or running cycle and its jobs |
| `GET /discovery/candidates` · `GET /discovery/candidates/{id}` | viewer | List (query `status`, `all`) / detail with evidence provenance (quote, URL, licence, published, retrieved, content hash) |
| `POST /discovery/candidates/{id}/research` | analyst | `{ note? }` queues a deterministic Opportunity Analyst mission ($0) on `candidate:<id>` (202) |
| `POST /discovery/candidates/{id}/request-promotion` | analyst | Opens an approval request (201). Nothing is promoted |
| `POST /discovery/candidates/{id}/promote` | admin | Creates an opportunity and links the evidence. Only after the promotion request was approved; the database enforces this too |
| `POST /discovery/candidates/{id}/merge` · `/reject` | admin | `{ opportunityId }` attaches the evidence to an existing opportunity / `{ note? }` rejects. Decided candidates cannot be reopened. Promote and reject also record an outcome |
| `GET /discovery/portfolio` | viewer | Ranked open candidates (query `includeWeak=1`): tier and label, industry, customer, problem, evidence (demand band, independent sources), market (potential customers, SAM), competitors, revenue hypothesis (ACV and its source, scenarios labelled assumptions), complexity, attractiveness band, risks, next action; `hidden` counts (duplicates, weak, rejected) |
| `GET /discovery/candidates/{id}/assessment` | viewer | Latest assessment (the ten questions with answer, basis, confidence and sources; market, demand, landscape, sizing, commercial dimensions, priority, validation pack, methodology), version history, runs, the latest run's data requests, outcomes, current assumptions |
| `POST /discovery/candidates/{id}/reassess` | analyst | Queue a re-assessment for the worker (202). Cached statistics are reused; refused for closed candidates and under emergency stop; one active assessment per candidate |
| `PUT /discovery/candidates/{id}/assumptions` | analyst | `{ profile?, acvUsd?, sizeMin?, sizeMax?, conservative?, base?, optimistic?, note? }` (blank = unknown). Labelled as the user's assumptions in every output, then re-assessed |
| `POST /discovery/candidates/{id}/outcome` | admin | `{ outcome: approved\|rejected\|validated\|abandoned, reason (≥ 3 chars, real result), source?: experiment\|manual }` (201). Append-only |
| `GET /discovery/learning` | viewer | Outcome statistics by tier, profile and source, and calibrations with their backtest and recorded impact |
| `POST /discovery/calibrations` | admin | Backtests weight changes on recorded outcomes. 201 with the stored proposal, or 200 `{ sufficient: false, reason }` with nothing stored (fewer than 10 outcomes or 4 per side, or no improvement) |
| `POST /discovery/calibrations/{id}` | admin | `{ decision: apply\|reject, note? }`. Applying records the impact and supersedes the previous applied calibration. Weights never change otherwise |
| `GET /validation` | viewer | Stage E dashboard: counts (under validation, awaiting evidence, interviews, experiments running/completed, ready for selection, rejected), candidates in validation, recent comparisons |
| `POST /validation` | analyst | `{ candidateId, reason }` starts validation for a discovery candidate and stores programme v1. Contacts no one. 201 |
| `GET /validation/candidates/{id}` | viewer | Programme (ICP facts vs assumptions, hypotheses, questions, template, sample), evidence review (7 claim classes, independence, duplicates, conflicts, stale, unsupported), interviews (no contact details), commercial ladder, competition, experiments with approval status, 17-criterion score and gates, decisions, suggested next experiments |
| `POST /validation/candidates/{id}/decisions` | analyst (pause) / admin (resume, ready_for_selection, reject) | `{ decision, reason }`. Append-only |
| `POST /validation/candidates/{id}/programme` | analyst | New programme version (earlier versions kept) |
| `POST /validation/candidates/{id}/interviews` | analyst | Record an interview a person held: `{ interviewDate, accountLabel, intervieweeRole, problemConfirmed, frequency?, urgency?, budget?, authority?, existingSpendUsdPerYear?, problemCostUsdPerYear?, currentSolution?, statements?, objections?, followUp?, attachments? }`. Contact fields (`contactName`, `contactEmail`, `organizationName`) need an admin and `consent` |
| `GET` · `DELETE /validation/interviews/{id}/contact` | admin | Read (audited) or delete an interviewee's contact details |
| `POST /validation/candidates/{id}/commercial-evidence` | analyst; admin for commitments | `{ kind: survey_interest\|interview_interest\|stated_wtp\|letter_of_intent\|signed_agreement\|deposit\|revenue, accountLabel, description, amountUsd?, period?, reference? }`. Commitments need a document reference; nothing is invoiced |
| `POST /validation/commercial-evidence/{id}/verify` | admin | Mark verified against its document (once) |
| `POST /validation/candidates/{id}/competitors` | analyst | Upsert by name, one of 7 categories; `pricing` requires an https `pricingSourceUrl` |
| `POST /validation/candidates/{id}/experiments` | analyst | `{ type (10 types), segment?, title?, hypothesis?, estCostMaxUsd? (default 0) }`. A plan only; approval gates set from the type |
| `POST /validation/experiments/{id}/approval` | analyst | Sends the experiment's gates to Human Approvals (spending > contract commitment > publishing > external communication > data collection). Status and results use `PATCH /experiments/{id}` (now also `conclusion`); `running`/`completed` need the approved approval |
| `POST /validation/candidates/{id}/review` | analyst + agent.run | Queue the Opportunity analyst's validation review (seven specialists, deterministic). 202 |
| `POST /validation/candidates/{id}/outcomes` | admin | `{ outcome (10 validation outcomes), reason }`, with the 17 scores snapshotted for learning |
| `GET /validation/selection` · `POST /validation/selection` | viewer / analyst | Latest comparison (query `id`), or run one: shortlist of up to 3, side-by-side scores, pilot recommendation or `none_ready` with reason. Stored as a proposal |
| `POST /validation/selection/{id}/decision` | admin | `{ decision: accept\|decline, comment }`. Accepting a run that recommends nothing returns 422; accepting selects for a pilot and creates no venture |
| `GET /validation/history` | viewer | Validation decisions, comparison runs, selection-weight versions |
| `POST /validation/weights` · `/validation/weights/{id}/decision` | settings.manage | Propose weights from validation outcomes (`{ profile }`; `stored: false` below 12 outcomes) · `{ decision: apply\|reject }` |
| `GET /cost-events` | viewer | Query: `limit` (default 200), `ventureId`, `category` |
| `POST /cost-events` | admin | Record a cost |
| `GET /finance/summary` | viewer | Month-to-date spend, limits, alert state, breakdowns |

### Bodies

**`POST /opportunities`**

```json
{
  "title": "Remittance reconciliation for dental clinics",
  "summary": "…", "problemStatement": "…", "targetCustomer": "…", "customerSegments": "…",
  "painPoints": "…", "proposedSolution": "…", "monetizationModel": "…",
  "marketSizeAssumptions": "…", "estimatedTamUsd": 250000000, "researchNotes": "…",
  "categoryName": "Healthcare ops", "tags": ["dental", "fintech"],
  "stage": "inbox", "source": "manual", "discoveredAt": "2026-12-01"
}
```

- Only `title` is required.
- `stage` may be any research stage (inbox … opportunity_scored). Approval stages are set only by the approval workflow.

**`POST /evidence`**

```json
{
  "opportunityId": "uuid", "title": "Forum thread on reconciliation pain",
  "category": "community_discussion", "evidenceStatus": "unverified_claim",
  "sourceUrl": "https://…", "sourceName": "…", "collectedAt": "2026-12-01",
  "customerSegment": "…", "painPoint": "…", "description": "…", "observation": "…",
  "confidence": "medium", "notes": "…"
}
```

- `evidenceStatus` is one of `verified_fact`, `unverified_claim`, `assumption`, `hypothesis`.
- `verified_fact` requires `sourceUrl` and records the caller as the verifier.

**`POST /approvals`**

```json
{
  "approvalType": "opportunity_approval", "title": "Approve ClearRemit for venture creation",
  "proposedAction": "…", "rationale": "…", "riskLevel": "medium",
  "estimatedFinancialImpactUsd": 5000, "opportunityId": "uuid", "ventureId": null,
  "evidenceIds": ["uuid"], "dueAt": "2026-12-31"
}
```

**`POST /approvals/{id}/decision`**

```json
{ "decision": "approved" | "rejected" | "changes_requested", "comment": "required unless approved" }
```

- Self-approval follows the organization setting.
- Recording a decision **executes nothing externally**.

**`POST /agent-runs`** *(external runtime report)*

```json
{
  "agentKey": "market_research", "status": "succeeded", "mode": "live",
  "provider": "anthropic", "model": "model-id", "inputTokens": 1200, "outputTokens": 400,
  "estimatedCostUsd": 0.02, "startedAt": "2026-12-12T10:00:00Z", "completedAt": "2026-12-12T10:00:05Z",
  "output": { "summary": "…" }, "errorMessage": null, "opportunityId": "uuid"
}
```

How the cost is set:
- If `estimatedCostUsd` is supplied, it is used.
- Otherwise the cost is computed from the org's `model_pricing`, if the model has a price.
- Otherwise it is stored as **unknown** (null). It is never guessed.

A positive cost also creates a linked cost event.

**`POST /cost-events`**

```json
{
  "provider": "anthropic", "costUsd": 12.5, "costCategory": "ai_model", "usageType": "completion",
  "model": "…", "inputTokens": 100000, "outputTokens": 20000, "isEstimate": false,
  "occurredAt": "2026-12-12", "description": "…", "agentId": null, "ventureId": null, "opportunityId": null
}
```

- Crossing a spending limit's alert threshold writes a `budget.threshold_crossed` audit event.
- This endpoint records spend. It does **not** make any payment.

## Example session

```bash
TOKEN=$(curl -s localhost:3000/api/v1/auth/token -H 'content-type: application/json' \
  -d '{"email":"you@example.com","password":"…"}' | jq -r .data.token)
curl -s localhost:3000/api/v1/opportunities -H "authorization: Bearer $TOKEN"
curl -s localhost:3000/api/v1/opportunities -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"title":"New opportunity","tags":["b2b"]}'
```

The Python client in `services/agent-runtime/ventureos_agents/client.py` wraps the token exchange, agent listing, run reporting and the pre-flight check:

```python
from ventureos_agents.client import VentureOSClient, require_allowed
client = VentureOSClient("http://localhost:3000"); client.login(email, password)
require_allowed(client.preflight("market_research", input_tokens=1200, max_output_tokens=800))  # raises unless "allowed"
```

Funding Intelligence has no API endpoints yet; it is managed in the UI (`/funding`).
