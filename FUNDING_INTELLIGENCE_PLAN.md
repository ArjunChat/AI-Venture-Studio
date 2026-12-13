# VentureOS — Funding Intelligence Plan

**Goal:** find **non-dilutive** funding that genuinely fits a specific venture, and assess eligibility honestly against the entity that would *actually* apply.

**Not a goal:** claiming funding is available, assuming eligibility, submitting applications or making legal representations. VentureOS does none of these.

## 1. Starting position: unincorporated

VentureOS is **not incorporated**. There is no parent company, LLC, corporation or subsidiary, and the software assumes none.

- An **organization (workspace)** holds many **ventures**. Each venture's costs are recorded separately (Finance → *By venture*).
- Each venture may point to an **applicant legal entity**. Today that will often be an *unincorporated individual founder*. It can be left "Not decided".
- A future holding-company structure is supported without being assumed. Entity type, status (`planned` → `forming` → `registered`), jurisdiction, ownership and control are configurable fields. A *planned* entity is recorded as planned and **cannot** be used to claim verified eligibility.
- No legal entity is created or registered by VentureOS. No tax IDs, SSNs/EINs or bank details are stored.

**Implication.** Many programs, SBIR/STTR included, require an existing for-profit business that meets ownership and size rules. An unincorporated founder will usually be **ineligible** or **requires confirmation** for those until an entity actually exists. The system records that truthfully instead of borrowing eligibility from a future structure.

## 2. Data model (migration `20261213000300_entities_funding.sql`)

| Table | Purpose | Key fields |
|---|---|---|
| `legal_entities` | The actual applicant | `entity_type`, `status`, jurisdiction country/region, principal location, `is_for_profit`, `us_ownership_pct`, `employee_count`, ownership & control notes, `details_verified_by/at`, `verification_basis` |
| `ventures.legal_entity_id` | Which entity a venture would apply through | Plus `ownership_notes` |
| `funding_programs` | What a program offers, **as stated by its official source** | See the field list below |
| `funding_assessments` | Fit of one program for one venture / applicant | See the field list below |

`funding_programs` fields:
- name, sponsor, `program_type`, `official_url` (https only)
- amount/benefit, `takes_equity`, deadline and deadline note
- eligibility rules, company-structure requirements, ownership/control requirements, geographic restrictions
- permitted use of funds, matching requirements, reporting requirements
- `source_status` (`unverified` / `verified` / `outdated`), `source_verified_by/at`, `source_note`

`funding_assessments` fields:
- `eligibility_status`, rationale, open questions, `eligibility_basis`, `eligibility_verified_by/at`
- fit notes, priority
- `application_status`, linked `approval_id`, next action and due date

**Program types:** federal grant, SBIR/STTR, state grant, university partnership, competition/prize, non-equity accelerator, corporate program, economic development incentive, paid pilot, sponsored research, cloud/software credits, other.

**Eligibility statuses.** These are the four distinctions the studio requires, plus "not assessed":

| Status | Meaning |
|---|---|
| **Verified eligible** | Confirmed against the program's **verified** official source, for an applicant entity whose details were **verified**, with a written basis (e.g. program-officer email, counsel's confirmation). Recorded by the signed-in user. |
| **Potentially eligible** | Appears to fit on paper; not confirmed. |
| **Requires professional or sponsor confirmation** | Depends on facts or interpretations a lawyer, accountant or the sponsor must confirm. |
| **Ineligible** | A stated requirement is not met. |
| Not assessed | No review yet. |

**Application statuses:** identified, researching, preparing, *submitted (by a human, outside VentureOS)*, awarded, rejected, withdrawn, not pursuing.

## 3. Guard rails (enforced in the database, not just the UI)
1. **No unverified "verified".** A program's source can only be `verified` with an https official URL, stamped with the signed-in user and the time.
   - Editing the terms of a verified program without a new verification note marks it **outdated**.
2. **No assumed eligibility.** `verified_eligible` requires all of:
   - a verified program source;
   - an applicant entity with verified details;
   - a written basis;
   - recording by the signed-in user. Nobody can be named as verifier on someone else's behalf.
3. **Lapses propagate.** If a program's source becomes unverified or outdated, or an applicant's verified details change, its "verified eligible" assessments drop to *requires confirmation* automatically. The change is audited.
4. **No submissions by software.** `submitted_externally` and `awarded` require an **approved** `funding_application` approval.
   - The approval authorizes a *person* to apply outside VentureOS.
   - The approval request says so explicitly and flags caveats: unverified source, unconfirmed eligibility, equity.
5. **Permissions.**
   - Applicant entities: admins and owners.
   - Programs and assessments: analysts and up.
   - Deletions: admins and up.
   - Viewers: read only.
6. **Audit.** Every create, update, verification, downgrade and approval request is in the append-only audit log.
7. **No pre-loaded programs.** Nothing is seeded. Every program is entered from its official source by a person, so nothing appears "available" by default.

## 4. Workflow
1. **Record the applicant.**
   - Go to **Funding → Applicant entities** and add the real applicant (e.g. "Founder (unincorporated)").
   - Verify its details only with a basis (registry record, formation documents, professional advice).
2. **Link ventures.** Edit the venture and choose its applicant entity. Add ownership and control notes.
3. **Add programs** from official sources. Mark the source *verified* only after checking the sponsor's page.
4. **Assess fit per venture.**
   - Map each stated requirement to the applicant's actual facts.
   - Record open questions.
   - Choose the honest eligibility status.
   - Prioritize genuine fit: technology, research purpose, ownership, geography and permitted use.
5. **Request approval to apply.** Use this from the program page when it is worth pursuing.
6. **Apply outside VentureOS** (a person does this). Then record *submitted* and later the outcome.

## 5. Strategy: non-dilutive first, genuine fit only
Priority order for a pre-revenue, unincorporated studio. This is a strategy, not a statement that any of these are available.

1. **Cloud and software credits.** Often open to early founders; low effort. Check each provider's current terms.
2. **Competitions, prizes and non-equity accelerators.** Some accept individuals or pre-incorporation teams. Confirm whether any program takes equity (`takes_equity`).
3. **Paid pilots.** Revenue from customers is the most reliable non-dilutive capital. Track them as programs of type *paid pilot*.
4. **State and local economic-development programs.** Rules vary widely by state; many require a registered business in the state.
5. **University partnerships and sponsored research.** Relevant only where a venture has a real research component.
6. **SBIR/STTR and federal research grants.** Only for ventures with genuine R&D content, and only once an eligible entity exists. Do **not** assume a general venture studio qualifies for research grants.

### SBIR/STTR: status and baseline rules (verify before use)
- **Reauthorization.** The program's authority lapsed on 2025-09-30. It was reauthorized in April 2026 (Small Business Innovation and Economic Security Act of 2026) through 2031-09-30, with changes including expanded foreign-risk screening. Agencies reopened solicitations from spring 2026. Sources:
  - [Crowell & Moring](https://www.crowell.com/en/insights/client-alerts/sbirsttr-programs-reauthorized-after-six-month-lapse)
  - [Covington / Inside Government Contracts](https://www.insidegovernmentcontracts.com/2026/03/is-congress-finally-reauthorizing-sbir-sttr-and-whats-changing/)
  - [GovCon Feed](https://govconfeed.com/article/sbir-sttr-reauthorized-2031-solicitations-reopen-may-2026)

  These are secondary sources: confirm on SBIR.gov and in each agency's current solicitation.
- **Baseline eligibility** (per [SBIR.gov eligibility FAQ](https://www.sbir.gov/faq/eligibility-requirements) and [13 CFR 121.702](https://www.ecfr.gov/current/title-13/chapter-I/part-121/subpart-A/subject-group-ECFRb7921b3fcf04228/section-121.702)):
  - a **for-profit** business concern;
  - **more than 50% directly owned and controlled** by U.S. citizens or permanent residents (or by eligible small businesses);
  - **≤ 500 employees** including affiliates;
  - agency-specific rules on top.

  An **unincorporated individual is not a business concern** for these purposes. Treat SBIR/STTR as *ineligible / requires confirmation* until a qualifying entity actually exists.

## 6. Future work (not built)
- **Research agent (Phase 2).** Proposes candidate programs as **unverified** leads with source links. It never marks anything verified, and runs within the AI spending controls.
- **Deadline reminders** (in-app only; no outbound email without authorization).
- **Fit scoring** that reuses the opportunity scoring framework.
- **Document checklists per program.** Still no submission, signing or representations.
