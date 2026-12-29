import { create } from 'zustand';
import type { SlotId, WeaponId } from '../data/combat/weapons';
import type { OrderId } from '../data/combat/squad';

export interface WeaponView { id: WeaponId; name: string; category: string; rounds: number; magazine: number; reserve: number; /** 0 to 1 while reloading. */ reload: number }
export interface MemberView { id: string; name: string; health: number; down: boolean; order: OrderId; distance: number }
export interface Contact { id: string; x: number; z: number; /** 0 unaware, 1 certain. */ awareness: number; state: 'calm' | 'curious' | 'hostile'; seen: boolean }
export interface Bark { id: number; speaker: string; text: string }
export interface OptionalView { id: string; title: string; hint: string; count: [number, number] | null; marker: { x: number; z: number } | null }
/** What the combat HUD shows. Published by the engine a few times a second; never read back by the rules. */
export interface CombatView {
  weapon: WeaponView | null; slots: Record<SlotId, { name: string; rounds: number; reserve: number }> | null; hold: 'none' | 'zone' | 'friend' | 'wall'; aim: number; /** Crosshair gap as a share of the screen height. */ gap: number; scoped: boolean;
  squad: MemberView[]; order: OrderId; contacts: Contact[]; contact: boolean; down: boolean;
  /** Last confirmed hit, for the crosshair. */ hit: { at: number; kind: 'hit' | 'down' | 'plate' } | null; /** Directions damage came from, radians in the world. */ hurts: { id: number; bearing: number; at: number }[];
  menu: boolean; barks: Bark[]; optional: OptionalView[];
  bark(speaker: string, text: string): void;
}
let next = 1;
export const EMPTY_COMBAT = { weapon: null, slots: null, hold: 'none' as const, aim: 0, gap: 0.03, scoped: false, squad: [], order: 'follow' as OrderId, contacts: [], contact: false, down: false, hit: null, hurts: [], menu: false, barks: [], optional: [] };
export const useCombat = create<CombatView>((set) => ({
  ...EMPTY_COMBAT,
  bark(speaker, text) { const id = next++; set((s) => ({ barks: [...s.barks.slice(-1), { id, speaker, text }] })); setTimeout(() => set((s) => ({ barks: s.barks.filter((b) => b.id !== id) })), 2600 + text.length * 42); },
}));
