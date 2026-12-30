import { create } from 'zustand';
import type { DialogueLine } from '../data/dialogue/mission01';
import type { LocationId } from '../data/world/layout';
import type { CharacterId } from '../game/characters/CharacterData';
import type { Recovered, SaveGame } from '../game/save/SaveManager';

export type Phase = 'loading' | 'menu' | 'playing';
export type MenuScreen = 'main' | 'campaign' | 'characters' | 'settings' | 'credits' | 'exit';
export type Overlay = null | 'intro' | 'pause' | 'settings' | 'map' | 'dialogue' | 'complete' | 'loadout' | 'failed';
export interface Toast { id: number; kind: 'objective' | 'discovery' | 'info'; title: string; text: string }
export interface DialogueState { targetId: string; title: string; kind: 'npc' | 'object'; lines: DialogueLine[]; index: number }

interface GameState {
  phase: Phase; progress: number; loadingLabel: string; error: string | null;
  screen: MenuScreen; startAfterSelect: boolean; overlay: Overlay;
  characterId: CharacterId; missionId: string; save: SaveGame | null; /** A replay that was left before its end. */ replay: SaveGame | null; /** What is being played is a replay. */ replaying: boolean; /** Why the last save is not what is offered. */ trouble: Recovered['trouble'];
  objectiveIndex: number; /** Advice for the current objective, shaped by what has happened. */ hint: string; /** Where it leads. */ marker: { x: number; z: number } | null; objectiveCount: [number, number] | null; finished: boolean; playSeconds: number;
  /** Counts up whenever the view should open from black again. */ dark: number;
  /** The scene being played: whether it leads the view right now, and whether it opened from black. */ scene: { id: string; guided: boolean; fade: boolean } | null;
  discovered: LocationId[]; dialogue: DialogueState | null; toasts: Toast[]; savedAt: number;
  toast(kind: Toast['kind'], title: string, text: string): void;
}
let nextToast = 1;
export const useGame = create<GameState>((set) => ({
  phase: 'loading', progress: 0, loadingLabel: 'Starting', error: null, screen: 'main', startAfterSelect: false, overlay: null,
  characterId: 'aditya', missionId: '', save: null, replay: null, replaying: false, trouble: null, objectiveIndex: 0, hint: '', marker: null, objectiveCount: null, finished: false, playSeconds: 0, scene: null, dark: 0, discovered: [], dialogue: null, toasts: [], savedAt: 0,
  toast(kind, title, text) { const id = nextToast++; set((s) => ({ toasts: [...s.toasts.slice(-2), { id, kind, title, text }] })); setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 5200); },
}));
