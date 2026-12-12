export type Row = Record<string, unknown>;

/** Minimal query surface shared by PGlite and postgres.js transactions. */
export interface Queryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface UserClaims {
  userId: string;
  email?: string;
}

export interface Database {
  readonly kind: "pglite" | "postgres";
  /**
   * Run `fn` in a transaction as the `authenticated` role with the user's
   * JWT claims set, so Row Level Security applies to every statement.
   */
  withUser<T>(claims: UserClaims, fn: (tx: Queryable) => Promise<T>): Promise<T>;
  /**
   * Run `fn` in a privileged transaction (bypasses RLS). Only for trusted
   * server-side operations: authentication, migrations, health checks.
   * Never call with user-controlled SQL.
   */
  withService<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  /** Execute a multi-statement SQL script (migrations). */
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}
