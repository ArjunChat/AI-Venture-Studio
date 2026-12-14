/**
 * Exclusive claiming under REAL concurrency: many connections claim at the
 * same time against PostgreSQL (PGlite has a single connection, so it cannot
 * show true parallelism). Runs only when TEST_DATABASE_URL points at a
 * THROWAWAY, fully migrated PostgreSQL; it removes everything it creates.
 */
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PostgresDatabase } from "@/lib/db/postgres";
import { setDbForTesting } from "@/lib/db";
import { claimJobs } from "@/lib/worker/queue";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("worker claims against real PostgreSQL", () => {
  it("never hands the same job to two workers, even with 12 parallel connections", async () => {
    const db = new PostgresDatabase(url!, { max: 12 });
    setDbForTesting(db);
    const slug = `claim-${randomUUID().slice(0, 8)}`;
    try {
      const org = (await db.withService((tx) => tx.query<{ id: string }>(`insert into public.organizations (name, slug) values ('Claim test', $1) returning id`, [slug])))[0].id;
      const venture = (await db.withService((tx) => tx.query<{ id: string }>(`insert into public.ventures (organization_id, name) values ($1, 'Claim venture') returning id`, [org])))[0].id;
      await db.withService(async (tx) => {
        for (let i = 0; i < 40; i++) {
          await tx.query(`insert into public.agent_jobs (organization_id, venture_id, pipeline_id, step_key, agent_key, label, state, dispatch) values ($1,$2,$3,'blueprint','venture_blueprint','Claim probe','ready','worker')`,
            [org, venture, randomUUID()]);
        }
      });
      const batches = await Promise.all(Array.from({ length: 12 }, (_, i) => claimJobs(`pg-worker-${i}`, 6, { leaseSeconds: 60, perOrgConcurrency: 1000 })));
      const ids = batches.flat().map((j) => j.id);
      expect(ids.length).toBe(40);
      expect(new Set(ids).size).toBe(40);
      const rows = await db.withService((tx) => tx.query<{ n: number; workers: number }>(
        `select count(*)::int as n, count(distinct locked_by)::int as workers from public.agent_jobs where organization_id = $1 and state = 'running' and attempts = 1`, [org]));
      expect(rows[0].n).toBe(40);
      expect(rows[0].workers).toBeGreaterThan(1);
    } finally {
      await db.withService((tx) => tx.query(`delete from public.organizations where slug = $1`, [slug]));
      setDbForTesting(undefined);
      await db.close();
    }
  }, 60_000);
});
