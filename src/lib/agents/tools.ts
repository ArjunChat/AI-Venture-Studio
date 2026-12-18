/**
 * Agent operating system — tool implementations (server only).
 *
 * Every tool runs inside the worker's service transaction but is scoped to
 * the mission's organization and subject by its own WHERE clauses. Tools read
 * records or compute drafts; none writes, contacts anyone or spends money.
 * External tools in the registry have NO implementation here on purpose.
 */
import type { Queryable } from "@/lib/db/types";
import { recommendDecision } from "@/lib/intelligence/decision";
import { decisionInput } from "@/lib/services/decisions";

export interface ToolScope { orgId: string; opportunityId: string | null; ventureId: string | null }
type ToolImpl = (tx: Queryable, s: ToolScope, input: Record<string, unknown>) => Promise<Record<string, unknown>>;

/** A venture's facts about evidence and research live on the opportunity it came from. */
async function opportunityOf(tx: Queryable, s: ToolScope): Promise<string | null> {
  if (s.opportunityId) return s.opportunityId;
  if (!s.ventureId) return null;
  const r = await tx.query<{ id: string | null }>(`select opportunity_id as id from public.ventures where id = $1 and organization_id = $2`, [s.ventureId, s.orgId]);
  return r[0]?.id ?? null;
}

const IMPLS: Record<string, ToolImpl> = {
  async "subject.read"(tx, s) {
    if (s.opportunityId) {
      const r = (await tx.query<{ title: string; stage: string; problemStatement: string | null; targetCustomer: string | null }>(
        `select title, stage, problem_statement as "problemStatement", target_customer as "targetCustomer" from public.opportunities where id = $1 and organization_id = $2`, [s.opportunityId, s.orgId]))[0];
      return r ? { type: "opportunity", ...r } : { missing: true };
    }
    const v = (await tx.query<{ title: string; stage: string; targetCustomer: string | null }>(
      `select name as title, status as stage, target_customer as "targetCustomer" from public.ventures where id = $1 and organization_id = $2`, [s.ventureId, s.orgId]))[0];
    return v ? { type: "venture", ...v } : { missing: true };
  },

  async "evidence.summary"(tx, s) {
    const opp = await opportunityOf(tx, s);
    if (!opp) return { total: 0, sourced: 0, verified: 0, byStatus: {}, note: "No opportunity linked" };
    const rows = await tx.query<{ status: string; n: number; sourced: number }>(
      `select evidence_status as status, count(*)::int as n, count(source_url)::int as sourced
         from public.opportunity_evidence where organization_id = $1 and opportunity_id = $2 group by evidence_status`, [s.orgId, opp]);
    const byStatus = Object.fromEntries(rows.map((r) => [r.status, r.n]));
    return { total: rows.reduce((a, r) => a + r.n, 0), sourced: rows.reduce((a, r) => a + r.sourced, 0), verified: byStatus.verified_fact ?? 0, byStatus };
  },

  async "research.findings"(tx, s) {
    const opp = await opportunityOf(tx, s);
    const rows = await tx.query<{ simulated: boolean; stance: string; n: number }>(
      `select f.simulated, f.stance, count(*)::int as n
         from public.research_findings f join public.research_runs r on r.id = f.run_id
        where f.organization_id = $1 and (($2::uuid is not null and (f.opportunity_id = $2 or r.opportunity_id = $2)) or ($3::uuid is not null and r.venture_id = $3))
        group by f.simulated, f.stance`, [s.orgId, opp, s.ventureId]);
    const real = rows.filter((r) => !r.simulated);
    const stance = (k: string) => real.filter((r) => r.stance === k).reduce((a, r) => a + r.n, 0);
    return { real: real.reduce((a, r) => a + r.n, 0), simulated: rows.filter((r) => r.simulated).reduce((a, r) => a + r.n, 0), supporting: stance("supporting"), contradicting: stance("contradicting"), neutral: stance("neutral") };
  },

  async "competitors.list"(tx, s) {
    const rows = await tx.query<{ id: string; name: string; relationship: string; observations: number }>(
      `select p.id, p.name, l.relationship, (select count(*)::int from public.competitor_observations o where o.competitor_id = p.id and o.kind = 'observed') as observations
         from public.competitor_links l join public.competitor_profiles p on p.id = l.competitor_id
        where l.organization_id = $1 and (($2::uuid is not null and l.opportunity_id = $2) or ($3::uuid is not null and l.venture_id = $3))
        order by p.name limit 50`, [s.orgId, s.opportunityId, s.ventureId]);
    const seen = new Set<string>();
    return { competitors: rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true))) };
  },

  async "decision.recommend"(tx, s) {
    const subject = s.opportunityId ? { type: "opportunity" as const, id: s.opportunityId } : { type: "venture" as const, id: s.ventureId! };
    const { input } = await decisionInput(tx, s.orgId, subject);
    const r = recommendDecision(input);
    return {
      decision: r.decision, confidence: r.confidence, requiresApproval: r.requiresApproval, summary: r.explanation.summary, nextAction: r.explanation.nextAction,
      missing: r.explanation.missing, ...r.basis, draftOnly: true,
    };
  },
};

export const implementedTools = () => Object.keys(IMPLS);

export async function runTool(tx: Queryable, key: string, scope: ToolScope, input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const impl = IMPLS[key];
  if (!impl) throw new Error(`Tool ${key} has no implementation`);
  return impl(tx, scope, input);
}
