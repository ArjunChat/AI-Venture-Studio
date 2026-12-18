/**
 * Agent operating system on the database: missions queued by people and run
 * by the background worker, delegation to child missions, resume after the
 * children finish, follow-up tasks, escalation, cancellation, enforcement,
 * database guards (budget, narrowing grants, loops, $0), isolation and
 * versioned agent configuration. No model, network or external action.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { addCompetitor, createOpportunity } from "@/lib/services/opportunities";
import { createEvidence } from "@/lib/services/evidence";
import { listAgents, updateAgentConfig } from "@/lib/services/agents";
import { agentOsOverview, cancelMission, getMission, listMissions, startMission } from "@/lib/services/agent-missions";
import { Worker } from "@/lib/worker/worker";
import { CONTRACT_STEPS } from "@/lib/agents/runtime";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let analyst: AuthContext;
let viewer: AuthContext;
let outsider: AuthContext;
let opp: string;

const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.withService((tx) => tx.query<T>(sql, params));
const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));
const newWorker = () => new Worker({ log: () => undefined, config: { heartbeatIntervalMs: 1000, leaseSeconds: 30, shutdownGraceMs: 0, concurrency: 3 } });

async function runUntilIdle(w: Worker, maxTicks = 25) {
  await w.start({ loop: false });
  for (let i = 0; i < maxTicks; i++) {
    const r = await w.tick();
    await w.drain();
    if (!r.claimed.length && w.running === 0) {
      const pending = await svc<{ n: number }>(`select count(*)::int as n from public.agent_jobs where dispatch = 'worker' and state in ('ready', 'pending')`);
      if (!pending[0].n) return;
    }
  }
}

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("AgentOS");
  analyst = await addMember(owner, "analyst");
  viewer = await addMember(owner, "viewer");
  outsider = await createUserWithOrg("Elsewhere");
  opp = (await createOpportunity(owner, { title: "Receipt chasing for bookkeepers", problemStatement: "Bookkeepers spend hours chasing receipts.", targetCustomer: "Small bookkeeping firms" })).id;
  await createEvidence(owner, { opportunityId: opp, title: "Forum complaint about receipts", sourceUrl: "https://example.com/forum", category: "customer_complaint" });
  await addCompetitor(analyst, opp, { name: "ReceiptBot", competitorType: "direct" });
});

describe("starting missions", () => {
  it("validates agent, subject, grants and role", async () => {
    const subject = `opportunity:${opp}`;
    await expect(startMission(viewer, { agentKey: "market_research", objective: "Audit the evidence please", subject })).rejects.toMatchObject({ code: "forbidden" });
    await expect(startMission(analyst, { agentKey: "nobody", objective: "Audit the evidence please", subject })).rejects.toMatchObject({ code: "validation" });
    await expect(startMission(analyst, { agentKey: "market_research", objective: "Audit the evidence please", subject, tools: ["email.send"] })).rejects.toThrow(/never granted tools that act outside/);
    await expect(startMission(analyst, { agentKey: "market_research", objective: "Audit the evidence please", subject, tools: ["decision.recommend"] })).rejects.toThrow(/cannot grant tools/);
    await expect(startMission(outsider, { agentKey: "market_research", objective: "Audit the evidence please", subject })).rejects.toMatchObject({ code: "not_found" });
  });

  it("is idempotent per key", async () => {
    const a = await startMission(analyst, { agentKey: "competitor_intelligence", objective: "Map competitors for receipts", subject: `opportunity:${opp}`, idempotencyKey: "mission-key-001" });
    const b = await startMission(analyst, { agentKey: "competitor_intelligence", objective: "Map competitors for receipts", subject: `opportunity:${opp}`, idempotencyKey: "mission-key-001" });
    expect(b).toEqual({ missionId: a.missionId, created: false });
    await cancelMission(analyst, a.missionId);
  });
});

describe("running a delegated mission", () => {
  let root: string;
  beforeAll(async () => {
    root = (await startMission(analyst, { agentKey: "opportunity_validation", objective: "Assess receipt chasing before we commit", subject: `opportunity:${opp}` })).missionId;
    await runUntilIdle(newWorker());
  });

  it("delegates to three agents, resumes and finishes with a report", async () => {
    const { mission, children, steps, jobs } = await getMission(viewer, root);
    expect(children.map((c) => [c.agentKey, c.status, c.depth])).toEqual([
      ["market_research", "succeeded", 1], ["competitor_intelligence", "succeeded", 1], ["opportunity_scoring", "succeeded", 1],
    ]);
    expect(jobs.map((j) => [j.stepKey, j.state])).toEqual([["agent_mission", "succeeded"], ["agent_resume", "succeeded"]]);
    expect(["succeeded", "escalated"]).toContain(mission.status);
    expect(mission.childrenSpawned).toBe(3);
    expect(mission.result).toMatchObject({ executor: "rule_based", modelCalls: 0, costUsd: 0 });
    expect(mission.report).toMatch(/Evidence: insufficient · Competitors: 1/);
    for (const s of CONTRACT_STEPS) expect(steps.map((x) => x.step), s).toContain(s);
    // Children narrowed their grants.
    expect(children.find((c) => c.agentKey === "opportunity_scoring")!.permissions).toEqual(["decision.recommend"]);
  });

  it("proposes follow-up tasks once, on the root mission", async () => {
    const tasks = await svc<{ title: string; status: string }>(`select title, status from public.agent_tasks where description like $1`, [`%mission ${root}%`]);
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.every((t) => t.status === "pending")).toBe(true);
    expect(tasks.map((t) => t.title)).toContain("Collect sourced evidence");
    const childTasks = await svc(`select 1 from public.agent_tasks t join public.agent_missions m on t.description like '%mission ' || m.id || '%' where m.parent_id = $1`, [root]);
    expect(childTasks).toHaveLength(0);
  });

  it("records enforcement decisions and audit history", async () => {
    const d = await svc<{ action: string; allowed: boolean }>(`select action, allowed from public.execution_decisions where job_id in (select id from public.agent_jobs where agent_mission_id = $1 or agent_mission_id in (select id from public.agent_missions where parent_id = $1))`, [root]);
    expect(d.length).toBe(5);
    expect(d.every((x) => x.action === "agent_mission" && x.allowed)).toBe(true);
    const a = await svc<{ action: string }>(`select action from public.audit_logs where entity_id = $1 order by created_at`, [root]);
    expect(a.map((x) => x.action)).toContain("agent.mission_queued");
    expect(a.some((x) => /^agent\.mission_(succeeded|escalated)$/.test(x.action))).toBe(true);
  });

  it("is visible in the overview with health per agent", async () => {
    const o = await agentOsOverview(viewer);
    expect(o.aiCostUsd).toBe(0);
    expect(o.contract).toHaveLength(13);
    expect(o.agents.find((a) => a.key === "market_research")!.health.succeeded).toBeGreaterThanOrEqual(1);
    expect(o.tools.find((t) => t.key === "email.send")!.grantable).toBe(false);
    // A viewer could not grant a drafting tool (research.write).
    expect(o.agents.find((a) => a.key === "opportunity_validation")!.grantable).not.toContain("decision.recommend");
    expect((await listMissions(viewer)).map((m) => m.id)).toContain(root);
    await expect(getMission(outsider, root)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("guards", () => {
  let parent: string;
  beforeAll(async () => {
    parent = (await startMission(analyst, { agentKey: "opportunity_validation", objective: "Guard test mission objective", subject: `opportunity:${opp}`, tools: ["subject.read", "evidence.summary"] })).missionId;
  });
  const child = (o: Record<string, unknown> = {}) => {
    const v = { agent: "market_research", objective: "Child objective here", permissions: ["evidence.summary"], depth: 1, maxToolCalls: 2, maxChildren: 0, root: parent, ...o };
    return svc(`insert into public.agent_missions (organization_id, parent_id, root_id, depth, agent_key, objective, opportunity_id, permissions, max_tool_calls, max_children)
                values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, [owner.orgId, parent, v.root, v.depth, v.agent, v.objective, opp, v.permissions, v.maxToolCalls, v.maxChildren]);
  };

  it("people cannot create delegated missions or write results", async () => {
    await expect(asRaw(analyst, `insert into public.agent_missions (organization_id, parent_id, root_id, depth, agent_key, objective, created_by) values ($1,$2,$2,1,'market_research','Sneaky child mission',$3)`, [owner.orgId, parent, analyst.userId])).rejects.toThrow(/delegated missions and results come only/);
    await expect(asRaw(analyst, `update public.agent_missions set status = 'succeeded', report = 'done' where id = $1`, [parent])).rejects.toThrow(/only be written by the agent runtime/);
    await expect(asRaw(viewer, `update public.agent_missions set status = 'cancelled' where id = $1 returning id`, [parent])).resolves.toHaveLength(0);
    await expect(asRaw(analyst, `insert into public.agent_mission_steps (organization_id, mission_id, seq, step, status, summary) values ($1,$2,0,'report','ok','fake')`, [owner.orgId, parent])).rejects.toThrow();
  });

  it("delegation only narrows grants and budget, within depth, without loops", async () => {
    await expect(child({ permissions: ["decision.recommend"] })).rejects.toThrow(/cannot grant tools the parent mission does not hold/);
    await expect(child({ maxToolCalls: 50 })).rejects.toThrow(/larger budget/);
    await expect(child({ depth: 2 })).rejects.toThrow(/one level below/);
    const [c1] = await child();
    await expect(svc(`update public.agent_missions set permissions = '{subject.read,evidence.summary}' where id = $1`, [c1.id])).rejects.toThrow(/fixed when it is queued/);
    // Loop: the same agent/objective may not reappear below itself.
    await expect(svc(`insert into public.agent_missions (organization_id, parent_id, root_id, depth, agent_key, objective, opportunity_id, permissions, max_tool_calls)
                      values ($1,$2,$3,2,'market_research','child objective HERE',$4,'{evidence.summary}',1)`, [owner.orgId, c1.id, parent, opp])).rejects.toThrow(/loop/);
  });

  it("caps the number of children and keeps the AI budget at $0", async () => {
    await child({ objective: "Second child objective" });
    await child({ objective: "Third child objective" });
    await expect(child({ objective: "Fourth child objective" })).rejects.toThrow(/children_spawned|check constraint/);
    await expect(svc(`update public.agent_missions set cost_usd = 1 where id = $1`, [parent])).rejects.toThrow(/check constraint/);
    await expect(svc(`insert into public.agent_missions (organization_id, agent_key, objective, max_cost_usd) values ($1,'market_research','Paid mission attempt',5)`, [owner.orgId])).rejects.toThrow(/check constraint/);
  });

  it("a finished mission cannot be reopened", async () => {
    await cancelMission(analyst, parent);
    await expect(svc(`update public.agent_missions set status = 'queued' where id = $1`, [parent])).rejects.toThrow(/cannot be reopened/);
  });
});

describe("cancellation and enforcement", () => {
  it("cancelling before the worker runs cancels the mission and its job", async () => {
    const { missionId } = await startMission(analyst, { agentKey: "market_research", objective: "Audit evidence then cancel", subject: `opportunity:${opp}` });
    expect((await cancelMission(analyst, missionId)).cancelled).toBe(1);
    await runUntilIdle(newWorker());
    const { mission, jobs, steps } = await getMission(owner, missionId);
    expect(mission.status).toBe("cancelled");
    expect(jobs[0].state).toBe("cancelled");
    expect(steps).toHaveLength(0);
    await expect(cancelMission(analyst, missionId)).rejects.toThrow(/cannot be cancelled/);
  });

  it("a demoted creator's mission is refused before any work", async () => {
    const tmp = await addMember(owner, "analyst");
    const { missionId } = await startMission(tmp, { agentKey: "market_research", objective: "Audit evidence as a soon-demoted analyst", subject: `opportunity:${opp}` });
    await svc(`update public.user_roles set role = 'viewer' where organization_id = $1 and user_id = $2`, [owner.orgId, tmp.userId]);
    await runUntilIdle(newWorker());
    const { jobs, steps } = await getMission(owner, missionId);
    expect(jobs[0].state).toBe("failed");
    expect(jobs[0].lastError).toMatch(/Refused: Role viewer lacks agent.run/);
    expect(steps).toHaveLength(0);
  });
});

describe("versioned agent configuration", () => {
  it("every change writes an immutable version that new missions record", async () => {
    const agent = (await listAgents(owner)).find((a) => a.key === "competitor_intelligence")!;
    await updateAgentConfig(owner, agent.id, { name: agent.name, category: agent.category, description: "Maps competitors (v2)." });
    await updateAgentConfig(owner, agent.id, { name: agent.name, category: agent.category, description: "Maps competitors (v3)." });
    const v = await svc<{ version: number; config: { description: string } }>(`select version, config from public.agent_config_versions where agent_id = $1 order by version`, [agent.id]);
    expect(v.map((x) => x.version)).toEqual([1, 2]);
    expect(v[1].config.description).toBe("Maps competitors (v3).");
    await expect(asRaw(owner, `update public.agent_config_versions set config = '{}' where agent_id = $1`, [agent.id])).rejects.toThrow(/permission denied|append-only/);
    const { missionId } = await startMission(analyst, { agentKey: "competitor_intelligence", objective: "Map competitors under config v2", subject: `opportunity:${opp}` });
    expect((await getMission(viewer, missionId)).mission.configVersion).toBe(2);
    await cancelMission(analyst, missionId);
  });
});
