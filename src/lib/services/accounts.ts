import { getDb } from "@/lib/db";
import type { AuthContext } from "@/lib/auth/types";
import { DUMMY_HASH, hashPassword, verifyPassword } from "@/lib/auth/password";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors";
import { memberSchema, organizationSchema, roleChangeSchema, signUpSchema, uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, one, parse } from "./base";

/**
 * LOCAL AUTH MODE ONLY. Creates an auth.users row (the shim's equivalent of a
 * Supabase Auth user); the on_auth_user_created trigger creates the profile.
 */
export async function registerLocalUser(input: unknown): Promise<{ id: string; email: string }> {
  const d = parse(signUpSchema, input);
  const hash = await hashPassword(d.password);
  const db = await getDb();
  return db.withService(async (tx) => {
    const existing = await one<{ id: string }>(tx, `select id from auth.users where lower(email) = $1`, [d.email]);
    if (existing) throw conflict("An account with this email already exists.");
    const row = await one<{ id: string }>(
      tx,
      `insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, $2, $3::jsonb) returning id`,
      [d.email, hash, JSON.stringify({ full_name: d.fullName })],
    );
    return { id: row!.id, email: d.email };
  });
}

/** LOCAL AUTH MODE ONLY. Constant-ish time: always runs scrypt. */
export async function authenticateLocal(email: string, password: string): Promise<{ id: string; email: string } | null> {
  const db = await getDb();
  const normalized = email.trim().toLowerCase();
  const user = await db.withService((tx) =>
    one<{ id: string; email: string; encrypted_password: string | null }>(
      tx,
      `select id, email, encrypted_password from auth.users where lower(email) = $1`,
      [normalized],
    ),
  );
  const ok = await verifyPassword(password, user?.encrypted_password ?? DUMMY_HASH);
  if (!user || !ok) return null;
  await db.withService((tx) => tx.query(`update auth.users set last_sign_in_at = now() where id = $1`, [user.id]));
  return { id: user.id, email: user.email };
}

function slugify(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "studio";
  return base.length < 2 ? `${base}-org` : base;
}

/** Creates an organization owned by the user (RLS-scoped, via SECURITY DEFINER bootstrap). */
export async function createOrganization(user: { id: string; email: string }, input: unknown): Promise<{ id: string; slug: string }> {
  const d = parse(organizationSchema, input);
  const db = await getDb();
  return db.withUser({ userId: user.id, email: user.email }, async (tx) => {
    let slug = d.slug ?? slugify(d.name);
    for (let i = 0; i < 5; i++) {
      const taken = await one(tx, `select 1 from public.organizations where slug = $1`, [slug]);
      // RLS hides other tenants' orgs, so also rely on the unique constraint below.
      if (!taken) break;
      slug = `${slugify(d.name).slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
    }
    let orgId: string;
    try {
      orgId = (await one<{ id: string }>(tx, `select public.create_organization($1, $2) as id`, [d.name, slug]))!.id;
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        slug = `${slugify(d.name).slice(0, 40)}-${Date.now().toString(36).slice(-5)}`;
        throw conflict(`The workspace URL is taken. Try "${slug}".`);
      }
      throw err;
    }
    await tx.query(
      `insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary)
       values ($1, $2, 'user', 'organization.created', 'organization', $1, $3)`,
      [orgId, user.id, `Created organization "${d.name}" with default scoring framework, agent registry and $1,000/month budget`],
    );
    return { id: orgId, slug };
  });
}

export interface Member {
  userId: string;
  email: string;
  fullName: string | null;
  role: string;
  joinedAt: Date;
}

export async function listMembers(ctx: AuthContext): Promise<Member[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<Member>(
      `select u.id as "userId", u.email, u.full_name as "fullName", ur.role, ur.created_at as "joinedAt"
         from public.user_roles ur join public.users u on u.id = ur.user_id
        where ur.organization_id = $1
        order by case ur.role when 'owner' then 1 when 'admin' then 2 when 'analyst' then 3 else 4 end, u.email`,
      [ctx.orgId],
    ),
  );
}

/**
 * LOCAL AUTH MODE: owner creates a member account with an initial password
 * (communicated out of band). In Supabase mode use Supabase invitations instead.
 */
export async function addMemberLocal(ctx: AuthContext, input: unknown): Promise<void> {
  authorize(ctx, "members.manage");
  const d = parse(memberSchema, input);
  const db = await getDb();
  let userId: string;
  const existing = await db.withService((tx) => one<{ id: string }>(tx, `select id from auth.users where lower(email) = $1`, [d.email]));
  if (existing) {
    userId = existing.id;
  } else {
    userId = (await registerLocalUser({ email: d.email, fullName: d.fullName, password: d.password })).id;
  }
  await asUser(ctx, async (tx) => {
    const already = await one(tx, `select 1 from public.user_roles where organization_id = $1 and user_id = $2`, [ctx.orgId, userId]);
    if (already) throw conflict("This person is already a member.");
    await tx.query(`insert into public.user_roles (organization_id, user_id, role) values ($1, $2, $3)`, [ctx.orgId, userId, d.role]);
    await audit(tx, ctx, { action: "member.added", entityType: "user", entityId: userId, summary: `Added ${d.email} as ${d.role}` });
  });
}

export async function changeMemberRole(ctx: AuthContext, input: unknown): Promise<void> {
  authorize(ctx, "members.manage");
  const d = parse(roleChangeSchema, input);
  await asUser(ctx, async (tx) => {
    const before = await one<{ role: string; email: string }>(
      tx,
      `select ur.role, u.email from public.user_roles ur join public.users u on u.id = ur.user_id where ur.organization_id = $1 and ur.user_id = $2`,
      [ctx.orgId, d.userId],
    );
    if (!before) throw notFound("Member");
    if (before.role === d.role) return;
    await tx.query(`update public.user_roles set role = $3 where organization_id = $1 and user_id = $2`, [ctx.orgId, d.userId, d.role]);
    await audit(tx, ctx, {
      action: "member.role_changed", entityType: "user", entityId: d.userId,
      summary: `Changed ${before.email} from ${before.role} to ${d.role}`,
      changes: { role: { from: before.role, to: d.role } },
    });
  });
}

export async function removeMember(ctx: AuthContext, userId: string): Promise<void> {
  authorize(ctx, "members.manage");
  parse(uuid, userId);
  if (userId === ctx.userId) throw validationError("You cannot remove yourself. Transfer ownership first.");
  await asUser(ctx, async (tx) => {
    const rows = await tx.query<{ role: string }>(`delete from public.user_roles where organization_id = $1 and user_id = $2 returning role`, [ctx.orgId, userId]);
    if (!rows.length) throw notFound("Member");
    await audit(tx, ctx, { action: "member.removed", entityType: "user", entityId: userId, summary: `Removed a member (${rows[0].role})` });
  });
}

export async function updateProfile(ctx: AuthContext, fullName: string): Promise<void> {
  const name = fullName.trim();
  if (name.length < 2 || name.length > 120) throw validationError("Name must be 2–120 characters.");
  await asUser(ctx, async (tx) => {
    const r = await tx.query(`update public.users set full_name = $2 where id = $1 returning id`, [ctx.userId, name]);
    if (!r.length) throw forbidden();
    await audit(tx, ctx, { action: "user.profile_updated", entityType: "user", entityId: ctx.userId, summary: "Updated profile name" });
  });
}
