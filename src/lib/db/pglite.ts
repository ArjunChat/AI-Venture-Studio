import { PGlite, type Transaction } from "@electric-sql/pglite";
import { mkdirSync } from "node:fs";
import { applyUserClaims } from "./claims";
import type { Database, Queryable, Row } from "./types";

function wrap(tx: Transaction | PGlite): Queryable {
  return {
    async query<T = Row>(sql: string, params: unknown[] = []) {
      const res = await tx.query<T>(sql, params as never[]);
      return res.rows;
    },
  };
}

export class PGliteDatabase implements Database {
  readonly kind = "pglite" as const;
  private constructor(private readonly pg: PGlite) {}

  /** dataDir undefined => in-memory (tests). */
  static async open(dataDir?: string): Promise<PGliteDatabase> {
    if (dataDir) mkdirSync(dataDir, { recursive: true });
    const pg = dataDir ? await PGlite.create(dataDir) : await PGlite.create();
    return new PGliteDatabase(pg);
  }

  withUser<T>(claims: { userId: string; email?: string }, fn: (tx: Queryable) => Promise<T>) {
    return this.pg.transaction(async (tx) => {
      const q = wrap(tx);
      await applyUserClaims(q, claims);
      return fn(q);
    });
  }

  withService<T>(fn: (tx: Queryable) => Promise<T>) {
    return this.pg.transaction(async (tx) => fn(wrap(tx)));
  }

  async exec(sql: string) {
    await this.pg.exec(sql);
  }

  async close() {
    await this.pg.close();
  }
}
