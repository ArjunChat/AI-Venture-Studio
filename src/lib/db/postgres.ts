import postgres from "postgres";
import { applyUserClaims } from "./claims";
import type { Database, Queryable, Row } from "./types";

type Sql = ReturnType<typeof postgres>;
type TxSql = Parameters<Parameters<Sql["begin"]>[0]>[0];

function wrap(tx: TxSql | Sql): Queryable {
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

  constructor(url: string) {
    this.sql = postgres(url, {
      max: 10,
      idle_timeout: 30,
      // Supabase's transaction pooler (port 6543) does not support prepared statements.
      prepare: false,
      onnotice: () => {},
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

  async exec(script: string) {
    await this.sql.unsafe(script);
  }

  async close() {
    await this.sql.end({ timeout: 5 });
  }
}
