/**
 * The postgres.js adapter (Supabase path) must store JSON the same way PGlite
 * does. Runs only when TEST_DATABASE_URL points at a THROWAWAY PostgreSQL;
 * it writes nothing permanent (temporary table, rolled back).
 */
import { describe, expect, it } from "vitest";
import { PostgresDatabase, serializeJsonParam } from "@/lib/db/postgres";

describe("serializeJsonParam", () => {
  it("passes pre-serialized JSON through and serializes everything else once", () => {
    expect(serializeJsonParam('{"a":1}')).toBe('{"a":1}');
    expect(serializeJsonParam({ a: 1 })).toBe('{"a":1}');
    expect(serializeJsonParam([1, 2])).toBe("[1,2]");
  });
});

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("postgres.js adapter against real PostgreSQL", () => {
  it("stores objects and arrays as JSON objects and arrays, not strings", async () => {
    const db = new PostgresDatabase(url!, { max: 1 });
    try {
      const rows = await db.withService(async (tx) => {
        await tx.query("create temporary table vos_json_probe (o jsonb, a jsonb) on commit drop");
        await tx.query("insert into vos_json_probe values ($1::jsonb, $2::jsonb)", [JSON.stringify({ kind: "x" }), JSON.stringify(["a"])]);
        return tx.query<{ ot: string; at: string; kind: string; o: { kind: string } }>(
          "select jsonb_typeof(o) as ot, jsonb_typeof(a) as at, o->>'kind' as kind, o from vos_json_probe");
      });
      expect(rows[0]).toMatchObject({ ot: "object", at: "array", kind: "x", o: { kind: "x" } });
    } finally {
      await db.close();
    }
  });
});
