/**
 * Organization data transfer between VentureOS databases — e.g. from the
 * local PGlite database to a Supabase project.
 *
 * Safety properties:
 *  - Export is read-only.
 *  - Import defaults to a dry run; applying runs in ONE transaction, so it
 *    either fully succeeds or changes nothing.
 *  - Import never deletes or updates existing rows. It refuses when the
 *    organization (id or slug) already exists in the target.
 *  - Accounts are never copied (no password hashes leave the source). Users
 *    must already exist in the target (e.g. signed up via Supabase Auth) and
 *    are matched by email; their ids are re-mapped in every user reference.
 *  - The target must have every migration the source had.
 */
import type { Database, Queryable } from "./types";

export interface OrgExport {
  format: "ventureos-org-export";
  formatVersion: 1;
  exportedAt: string;
  migrations: string[];
  organization: Record<string, unknown>;
  users: { id: string; email: string; full_name: string | null }[];
  /** Table name -> rows, in dependency (insert) order. */
  tables: { name: string; rows: Record<string, unknown>[] }[];
}

interface Schema {
  /** Org-scoped tables (have organization_id) in FK-safe insert order. */
  order: string[];
  /** table -> columns that reference public.users(id). */
  userColumns: Map<string, { column: string; nullable: boolean }[]>;
  /** table -> generated columns (excluded on insert). */
  generated: Map<string, Set<string>>;
  /** table -> columns of non-deferred self-references (rows are inserted parents first). */
  selfRefs: Map<string, string[]>;
}

async function readSchema(tx: Queryable): Promise<Schema> {
  const tables = (
    await tx.query<{ table_name: string }>(
      `select table_name from information_schema.columns
        where table_schema = 'public' and column_name = 'organization_id' order by table_name`,
    )
  ).map((r) => r.table_name);
  const edges = await tx.query<{ src: string; dst: string }>(
    `select distinct c.conrelid::regclass::text as src, c.confrelid::regclass::text as dst
       from pg_constraint c
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace and c.conrelid <> c.confrelid
        and not c.condeferred`, // initially deferred keys are checked at commit, so they do not constrain the order
  );
  const strip = (n: string) => n.replace(/^public\./, "");
  const deps = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const e of edges) {
    const src = strip(e.src), dst = strip(e.dst);
    if (deps.has(src) && deps.has(dst)) deps.get(src)!.add(dst);
  }
  const order: string[] = [];
  const state = new Map<string, "visiting" | "done">();
  const visit = (t: string) => {
    if (state.get(t) === "done") return;
    if (state.get(t) === "visiting") throw new Error(`Foreign-key cycle involving ${t}; cannot order the transfer.`);
    state.set(t, "visiting");
    for (const d of deps.get(t)!) visit(d);
    state.set(t, "done");
    order.push(t);
  };
  for (const t of tables) visit(t);

  const userCols = await tx.query<{ tbl: string; col: string; nullable: string }>(
    `select c.conrelid::regclass::text as tbl, a.attname as col, case when a.attnotnull then 'NO' else 'YES' end as nullable
       from pg_constraint c
       join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      where c.contype = 'f' and c.confrelid = 'public.users'::regclass and c.connamespace = 'public'::regnamespace`,
  );
  const userColumns = new Map<string, { column: string; nullable: boolean }[]>();
  for (const r of userCols) {
    const t = strip(r.tbl);
    if (!userColumns.has(t)) userColumns.set(t, []);
    userColumns.get(t)!.push({ column: r.col, nullable: r.nullable === "YES" });
  }
  const gen = await tx.query<{ table_name: string; column_name: string }>(
    `select table_name, column_name from information_schema.columns where table_schema = 'public' and is_generated = 'ALWAYS'`,
  );
  const generated = new Map<string, Set<string>>();
  for (const g of gen) {
    if (!generated.has(g.table_name)) generated.set(g.table_name, new Set());
    generated.get(g.table_name)!.add(g.column_name);
  }
  const self = await tx.query<{ tbl: string; col: string }>(
    `select c.conrelid::regclass::text as tbl, a.attname as col
       from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace and c.conrelid = c.confrelid and not c.condeferred and a.attname <> 'organization_id'`,
  );
  const selfRefs = new Map<string, string[]>();
  for (const r of self) { const t = strip(r.tbl); selfRefs.set(t, [...(selfRefs.get(t) ?? []), r.col]); }
  return { order, userColumns, generated, selfRefs };
}

/** Orders rows so a row referenced by another (parent_id, duplicate_of, ...) is inserted first. */
function parentsFirst(rows: Record<string, unknown>[], cols: string[] | undefined): Record<string, unknown>[] {
  if (!cols?.length || rows.length < 2) return rows;
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  const out: Record<string, unknown>[] = [];
  const state = new Map<string, number>();
  const visit = (r: Record<string, unknown>) => {
    const id = r.id as string;
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) return; // a cycle within one table: leave the rest to constraints
    state.set(id, 1);
    for (const c of cols) { const p = byId.get(r[c] as string); if (p && p !== r) visit(p); }
    state.set(id, 2);
    out.push(r);
  };
  for (const r of rows) visit(r);
  return out;
}

async function appliedMigrations(tx: Queryable): Promise<string[]> {
  const rows = await tx.query<{ version: string }>(`select version from app.schema_migrations where version not like 'local:%' order by version`);
  return rows.map((r) => r.version);
}

/** Read-only export of one organization (by id or slug). */
export async function exportOrganization(db: Database, orgIdOrSlug: string): Promise<OrgExport> {
  return db.withService(async (tx) => {
    const org = (await tx.query<{ row: Record<string, unknown> }>(
      `select to_jsonb(o) as row from public.organizations o where o.id::text = $1 or o.slug = $1`,
      [orgIdOrSlug],
    ))[0]?.row;
    if (!org) throw new Error(`Organization "${orgIdOrSlug}" not found.`);
    const orgId = org.id as string;
    const schema = await readSchema(tx);
    const tables: OrgExport["tables"] = [];
    for (const name of schema.order) {
      const rows = (await tx.query<{ rows: Record<string, unknown>[] }>(
        `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) as rows from public.${name} t where t.organization_id = $1`,
        [orgId],
      ))[0].rows;
      tables.push({ name, rows });
    }
    // Every user referenced anywhere in the org's data (members, authors, verifiers…).
    const ids = new Set<string>();
    for (const t of tables) for (const c of schema.userColumns.get(t.name) ?? []) for (const r of t.rows) if (r[c.column]) ids.add(r[c.column] as string);
    const users = ids.size
      ? await tx.query<OrgExport["users"][number]>(`select id, email, full_name from public.users where id = any($1::uuid[])`, [[...ids]])
      : [];
    return {
      format: "ventureos-org-export", formatVersion: 1, exportedAt: new Date().toISOString(),
      migrations: await appliedMigrations(tx), organization: org, users, tables,
    };
  });
}

export interface ImportPlan {
  organization: { id: string; name: string; slug: string };
  counts: Record<string, number>;
  /** Source emails with no account in the target. */
  missingUsers: string[];
  /** Blocking problems; when non-empty nothing can be applied. */
  problems: string[];
  applied: boolean;
}

/**
 * Plans (dryRun, default) or applies an import. Applying requires zero problems.
 * With allowMissingUsers, references to missing users are set to NULL where
 * the column allows it and those memberships are skipped.
 */
export async function importOrganization(
  db: Database,
  data: OrgExport,
  opts: { dryRun?: boolean; allowMissingUsers?: boolean } = {},
): Promise<ImportPlan> {
  const dryRun = opts.dryRun ?? true;
  if (data.format !== "ventureos-org-export" || data.formatVersion !== 1) throw new Error("Unrecognised export file format.");
  const org = data.organization as { id: string; name: string; slug: string };

  const plan = async (tx: Queryable): Promise<{ p: ImportPlan; schema: Schema; idMap: Map<string, string> }> => {
    const problems: string[] = [];
    const target = new Set(await appliedMigrations(tx));
    const missingMigrations = data.migrations.filter((m) => !target.has(m));
    if (missingMigrations.length) problems.push(`Target database is missing migrations: ${missingMigrations.join(", ")}. Run db:migrate first.`);
    const clash = await tx.query(`select 1 from public.organizations where id = $1 or slug = $2`, [org.id, org.slug]);
    if (clash.length) problems.push(`An organization with this id or slug ("${org.slug}") already exists in the target. Import never overwrites.`);
    const schema = await readSchema(tx);
    const unknownTables = data.tables.map((t) => t.name).filter((n) => !schema.order.includes(n));
    if (unknownTables.length) problems.push(`Target has no tables: ${unknownTables.join(", ")}.`);

    const emails = data.users.map((u) => u.email.toLowerCase());
    const found = emails.length
      ? await tx.query<{ id: string; email: string }>(`select id, email from public.users where email = any($1::text[])`, [emails])
      : [];
    const byEmail = new Map(found.map((u) => [u.email, u.id]));
    const idMap = new Map<string, string>();
    const missingUsers: string[] = [];
    for (const u of data.users) {
      const t = byEmail.get(u.email.toLowerCase());
      if (t) idMap.set(u.id, t);
      else missingUsers.push(u.email);
    }
    if (missingUsers.length && !opts.allowMissingUsers) {
      problems.push(`${missingUsers.length} user(s) have no account in the target. Create them (e.g. sign up via Supabase Auth) or pass --allow-missing-users.`);
    }
    const owners = (data.tables.find((t) => t.name === "user_roles")?.rows ?? []).filter((r) => r.role === "owner" && idMap.has(r.user_id as string));
    if (!owners.length) problems.push("No owner of this organization exists in the target; the imported workspace would be unmanageable.");
    const counts = Object.fromEntries(data.tables.map((t) => [t.name, t.rows.length]));
    return { p: { organization: { id: org.id, name: org.name, slug: org.slug }, counts, missingUsers, problems, applied: false }, schema, idMap };
  };

  return db.withService(async (tx) => {
    const { p, schema, idMap } = await plan(tx);
    if (dryRun || p.problems.length) return p;
    // Rows are restored as they were written; guards that forbid the worker from
    // writing first-hand evidence read this transaction-local flag (service role only).
    await tx.query(`select set_config('app.restoring', 'on', true)`);

    const insert = async (table: string, rows: Record<string, unknown>[]) => {
      if (!rows.length) return;
      const cols = (await tx.query<{ column_name: string }>(
        `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER' order by ordinal_position`,
        [table],
      )).map((c) => `"${c.column_name}"`).join(", ");
      for (let i = 0; i < rows.length; i += 500) {
        await tx.query(
          `insert into public.${table} (${cols}) select ${cols} from jsonb_populate_recordset(null::public.${table}, ($1::text)::jsonb)`,
          [JSON.stringify(rows.slice(i, i + 500))],
        );
      }
    };

    await insert("organizations", [org]);
    for (const t of data.tables) {
      const userCols = schema.userColumns.get(t.name) ?? [];
      const rows: Record<string, unknown>[] = [];
      for (const src of t.rows) {
        const row = { ...src };
        let skip = false;
        for (const { column, nullable } of userCols) {
          const v = row[column] as string | null | undefined;
          if (!v) continue;
          const mapped = idMap.get(v);
          if (mapped) row[column] = mapped;
          else if (nullable) row[column] = null;
          else skip = true; // e.g. a membership for a user who does not exist in the target
        }
        if (!skip) rows.push(row);
      }
      await insert(t.name, parentsFirst(rows, schema.selfRefs.get(t.name)));
    }
    return { ...p, applied: true };
  });
}
