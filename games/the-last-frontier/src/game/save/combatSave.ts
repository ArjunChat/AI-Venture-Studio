import { ORDERS } from '../../data/combat/squad';
import { isPrimary } from '../../data/combat/weapons';
import { WORLD } from '../../data/world/layout';
import type { CombatSave } from '../missions/EncounterDirector';

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const list = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string').slice(0, 32) : []);
const pair = (v: unknown): [number, number] => (Array.isArray(v) ? [Math.floor(num(v[0], 0, 999, 999)), Math.floor(num(v[1], 0, 999, 999))] : [999, 999]);

/** Repairs the combat part of a save piece by piece. Returns null when there is none, as in older saves. */
export function parseCombat(raw: unknown): CombatSave | null {
  if (!obj(raw)) return null; const l = obj(raw.loadout) ? raw.loadout : {}, r = obj(l.rounds) ? l.rounds : {}, q = obj(raw.squad) ? raw.squad : null, e = obj(raw.enemies) ? raw.enemies : {}, L = WORLD.limit;
  return {
    loadout: { primary: isPrimary(l.primary) ? l.primary : 'rifle', active: l.active === 'primary' || l.active === 'secondary' ? l.active : null, rounds: { primary: pair(r.primary), secondary: pair(r.secondary) } },
    squad: q && Array.isArray(q.members) ? { order: ORDERS.find((o) => o.id === q.order)?.id ?? 'follow', members: q.members.filter(obj).filter((m) => typeof m.id === 'string').slice(0, 4).map((m) => ({ id: m.id as string, x: num(m.x, -L, L, 0), z: num(m.z, -L, L, 0), health: num(m.health, 0, 1, 1) })) } : null,
    enemies: Object.fromEntries(Object.entries(e).filter((x): x is [string, 'down' | 'gone'] => x[1] === 'down' || x[1] === 'gone').slice(0, 64)), optional: list(raw.optional), plates: list(raw.plates),
  };
}
