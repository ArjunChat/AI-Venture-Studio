import type { WeaponId, Zone } from '../../data/combat/weapons';

export interface Vec3 { x: number; y: number; z: number }
export type SurfaceKind = 'earth' | 'stone' | 'concrete' | 'wood' | 'metal' | 'cloth' | 'person' | 'none';
export type WeaponCue = 'draw' | 'holster' | 'dry' | 'magOut' | 'magIn' | 'action' | 'reloaded' | 'aim' | 'blocked';

/** What the rules tell the presentation. The list is emptied at the start of every step, so nothing piles up when nobody listens. */
export type CombatEvent =
  | { type: 'shot'; by: string; weapon: WeaponId; from: Vec3; to: Vec3; normal: Vec3; surface: SurfaceKind; target: string | null }
  | { type: 'cue'; cue: WeaponCue; weapon: WeaponId }
  | { type: 'hurt'; id: string; amount: number; zone: Zone | null; by: string | null; from: Vec3 | null }
  | { type: 'down'; id: string; by: string | null }
  | { type: 'up'; id: string; /** Who helped. Null when they got up alone. */ by: string | null }
  | { type: 'enemy'; id: string; state: string; from: string }
  | { type: 'alarm'; by: string; reached: number }
  | { type: 'order'; order: string; ok: boolean }
  | { type: 'plate'; id: string }
  | { type: 'bark'; speaker: string; text: string }
  | { type: 'notice'; kind: 'objective' | 'info'; title: string; text: string };
