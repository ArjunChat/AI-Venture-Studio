/**
 * AI gateway budget enforcement under REAL concurrency (12 connections):
 * parallel calls cannot overrun a call limit or the paid budget, because each
 * attempt locks the organization and counts in-flight reservations at their
 * worst case. Mocked provider only. Runs only when TEST_DATABASE_URL points at
 * a THROWAWAY, fully migrated PostgreSQL; it removes everything it creates.
 */
import { afterEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { PostgresDatabase } from "@/lib/db/postgres";
import { setDbForTesting } from "@/lib/db";
import { setProviderAdaptersForTests } from "@/lib/ai/providers";
import type { ProviderAdapter } from "@/lib/ai/types";
import { invokeModel } from "@/lib/services/ai-gateway";

const url = process.env.TEST_DATABASE_URL;
afterEach(() => setProviderAdaptersForTests(null));

describe.skipIf(!url)("AI gateway against real PostgreSQL", () => {
  it("parallel calls never exceed a call limit or the paid budget", async () => {
    const db = new PostgresDatabase(url!, { max: 12 });
    setDbForTesting(db);
    const slug = `ai-${randomUUID().slice(0, 8)}`;
    const svc = <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => db.withService((tx) => tx.query<T>(sql, p));
    let calls = 0;
    const adapter: ProviderAdapter = {
      kind: "openai", isConfigured: () => true,
      complete: async () => { calls++; await new Promise((r) => setTimeout(r, 40)); return { text: '{"answer":"ok"}', toolCalls: [], finishReason: "stop", usage: { inputTokens: 17, outputTokens: 1000, reportedCostUsd: null } /* = the worst-case estimate */, servedModel: null }; },
    };
    setProviderAdaptersForTests({ openai: adapter });
    const req = (orgId: string) => ({
      orgId, actorId: null, task: "classification" as const, purpose: "Concurrency probe", system: "s", prompt: "p",
      schema: z.object({ answer: z.string() }), schemaName: "answer", maxOutputTokens: 1000,
      scope: { agentKey: null, agentMissionId: null, ventureId: null, opportunityId: null },
    });
    try {
      const org = (await svc<{ id: string }>(`insert into public.organizations (name, slug) values ('AI concurrency', $1) returning id`, [slug]))[0].id;
      await svc(`insert into public.ai_models (organization_id, provider, model_name, label, tier, context_window, max_output_tokens, enabled) values ($1,'openai','probe-model','Probe','small',128000,4096,true)`, [org]);
      // $100 per million tokens: each call costs its worst case (17 in + 1000 out) × $100 / 1e6 ≈ $0.1017.
      await svc(`insert into public.model_pricing (organization_id, provider, model, input_usd_per_million, output_usd_per_million) values ($1,'openai','probe-model',100,100)`, [org]);
      await svc(`insert into public.ai_execution_policies (organization_id, paid_monthly_budget_usd, require_approval_for_paid_calls, approval_threshold_usd) values ($1, 0.35, false, 100)`, [org]);

      const results = await Promise.all(Array.from({ length: 12 }, () => invokeModel(req(org))));
      const ok = results.filter((r) => r.status === "succeeded").length;
      expect(ok).toBe(3); // floor($0.35 / $0.1017)
      expect(calls).toBe(ok);
      const spent = (await svc<{ s: number }>(`select coalesce(sum(cost_usd), 0)::float8 as s from public.cost_events where organization_id = $1`, [org]))[0].s;
      expect(spent).toBeLessThanOrEqual(0.35);
      const open = (await svc<{ n: number }>(`select count(*)::int as n from public.ai_invocations where organization_id = $1 and status = 'reserved'`, [org]))[0].n;
      expect(open).toBe(0);

      // A call limit holds too.
      await svc(`update public.ai_execution_policies set paid_monthly_budget_usd = 100 where organization_id = $1`, [org]);
      await svc(`insert into public.ai_usage_limits (organization_id, scope, period, max_calls) values ($1, 'organization', 'daily', $2)`, [org, ok + 2]);
      const more = await Promise.all(Array.from({ length: 10 }, () => invokeModel(req(org))));
      expect(more.filter((r) => r.status === "succeeded")).toHaveLength(2);
    } finally {
      await svc(`delete from public.organizations where slug = $1`, [slug]);
      setDbForTesting(undefined);
      await db.close();
    }
  }, 60_000);
});
