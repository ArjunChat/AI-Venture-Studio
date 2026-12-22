# ADR-017: Continuous opportunity discovery from free public sources

**Status:** Accepted · 2026-12-22

## Context
Stage C asks for a real discovery engine that keeps running in the background:
- it retrieves real public information and turns it into traceable evidence, signals, candidates and research missions;
- it makes no paid call (no paid API, paid search or model call);
- it bypasses no access control;
- it sends nothing for promotion without a person's approval;
- it does not claim to run continuously while the worker is stopped.

## Decision
1. **Connectors are data with an honest status** (`src/lib/discovery/connectors.ts`).

   Each connector records:
   - its publisher, source type, host allowlist and documentation link;
   - its licence and terms;
   - its rate limits (ours and the publisher's);
   - its extraction method, base reliability and limitations;
   - its cadence bounds.

   Status is one of `operational`, `limited`, `needs_configuration`, `blocked` or `not_implemented`. Only operational or limited connectors that need no key can be scheduled. The database refuses others as well.

   The `operational` status was set only after a live request to the real endpoint.

   | Status | Connectors |
   |---|---|
   | Blocked | Reddit and product reviews (terms prohibit or require an agreement); BLS (needs a registration key); job boards |
   | Needs configuration | Census, Regulations.gov and SAM.gov (each needs a free key) |
   | Not implemented | Web search (would be a paid service) |

2. **One fetcher, many adapters.** `PublicSourceFetcher` is the only network path. It enforces:
   - HTTPS only, with a per-connector host allowlist;
   - DNS resolution with private, loopback and link-local addresses refused (SSRF);
   - redirects re-checked hop by hop;
   - robots.txt checked and cached;
   - per-host token-bucket rate limits;
   - size and time limits;
   - no cookies and no credentials.

   The User-Agent is generic and carries no personal data.

   Adapters are pure. They plan URLs from config plus an incremental cursor, and parse responses into normalized items.

3. **Retrieved text is untrusted data.**
   - It is stripped of markup and personal data such as emails, phones and named contacts.
   - Text that reads as instructions is flagged `possible_prompt_injection`. It is stored for audit and never quoted as evidence.
   - Community search hits count only when they contain every word of the search term, because full-text APIs match words loosely.
   - Quotes are verbatim sentences that name the problem.

4. **A cycle is three worker jobs** on the existing queue: `discovery_retrieve`, then `discovery_analyze`, then `discovery_synthesize`.
   - The jobs belong to a `research_runs` row with `mode = 'discovery'`.
   - Each stage writes its own stats to `stages`, so a run can be traced and resumed.
   - Failures are isolated per request. Retryable ones (5xx, timeouts) go through the queue's retry policy; non-retryable ones (robots disallow, 4xx) fail the cycle.
   - The source then backs off and pauses after five consecutive failures.
   - The scheduler runs inside the worker's tick. It is throttled, uses `FOR UPDATE SKIP LOCKED`, and is skipped under emergency stop or with web retrieval off.
   - Cycles whose jobs all ended without closing are reconciled as failed.

5. **Dedupe and versioning.**
   - Items are unique per (organization, connector, external id).
   - An unchanged content hash only updates the item's last-seen time.
   - A changed hash creates a new version and resets the item's extraction.
   - The same content from another connector is linked with `duplicate_of` and is not counted twice.

6. **Measures stay separate.** Signal metrics are frequency, independent sources, connectors, severity, existing spending, willingness to pay, market size, competitive intensity and validation.
   - Market size and validation are never inferred. They stay unknown or "none".
   - A candidate needs at least 3 items from at least 2 independent origins. Mentions alone never qualify.

7. **Candidates are hypotheses** built by `buildCandidate`. They carry:
   - the 16 required fields and explicit missing information;
   - labels for what produced each part;
   - a preliminary score on the existing 14 criteria (unscored criteria stay unknown).

   A new candidate queues a deterministic Opportunity Analyst mission ($0). Its five delegates are customer problem, market research, competitor mapping, evidence audit and decision draft, and it records an `agent_review`.

   | Action | Who may do it | Gate |
   |---|---|---|
   | Request research | Analyst | None |
   | Reject or merge | Admin | None |
   | Promote to opportunity | Admin | An approved approval request, enforced by a database guard as well as the service |

8. **The command center only shows recorded state.** Its states are monitoring, worker stopped, no sources, web retrieval off and emergency stop. Monitoring is shown only with a fresh worker heartbeat.

## Consequences
- Discovery works with $0 spend and no keys. Census, Regulations.gov and SAM.gov can be added later by entering free keys.
- The worker needs a shared Postgres (`DATABASE_URL`). With PGlite alone, `npm run discovery:demo` runs one real in-process cycle.
- Candidate quality is bounded by deterministic extraction. A candidate is a starting point for research, never a validated opportunity.
- Migration `20261221000100_discovery_engine.sql` is applied locally only. It is not in the frozen eight-part Supabase bundle.
