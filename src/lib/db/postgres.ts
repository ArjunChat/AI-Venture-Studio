import postgres, { type TransactionSql } from "postgres";
import { applyUserClaims } from "./claims";
import type { Database, Queryable, Row } from "./types";

type Sql = ReturnType<typeof postgres>;

/**
 * Serializer for json/jsonb parameters. The services pass JSON that is
 * already serialized (`JSON.stringify(x)` with a `$n::jsonb` cast), as PGlite
 * expects. postgres.js would stringify that string again and store a JSON
 * *string* ("{\"a\":1}") instead of the object, so strings pass through
 * unchanged; any other value is serialized once.
 */
export function serializeJsonParam(x: unknown): string {
  return typeof x === "string" ? x : JSON.stringify(x);
}

function wrap(tx: TransactionSql | Sql): Queryable {
  return {
    async query<T = Row>(sql: string, params: unknown[] = []) {
      const rows = await tx.unsafe(sql, params as never[]);
      return rows as unknown as T[];
    },
  };
}

/** Supabase / any PostgreSQL via DATABASE_URL. */
export class PostgresDatabase implements Database {
  readonly kind = "postgres" as const;
  private readonly sql: Sql;

  constructor(url: string, opts: { max?: number } = {}) {
    this.sql = postgres(url, {
      max: opts.max ?? 10,
      idle_timeout: 30,
      // Supabase's transaction pooler (port 6543) does not support prepared statements.
      prepare: false,
      onnotice: () => {},
      types: {
        json: { to: 114, from: [114, 3802], serialize: serializeJsonParam, parse: (x: string) => JSON.parse(x) },
      },
    });
  }

  async withUser<T>(claims: { userId: string; email?: string }, fn: (tx: Queryable) => Promise<T>): Promise<T> {
    return (await this.sql.begin(async (tx) => {
      const q = wrap(tx);
      await applyUserClaims(q, claims);
      return fn(q);
    })) as T;
  }

  async withService<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    return (await this.sql.begin(async (tx) => fn(wrap(tx)))) as T;
  }

  /** True when connected to a Supabase project (its auth service role exists). */
  async isSupabase(): Promise<boolean> {
    const rows = await this.sql`select exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') as s`;
    return !!rows[0]?.s;
  }

  async exec(script: string) {
    await this.sql.unsafe(script);
  }

  async close() {
    await this.sql.end({ timeout: 5 });
  }
}
