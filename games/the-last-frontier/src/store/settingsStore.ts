import { create } from 'zustand';
import { isDifficulty, type DifficultyId } from '../data/combat/difficulty';
import { DEFAULT_BINDINGS, sanitizeBindings, type Bindings } from '../data/controls';
import { saveManager } from '../game/save/SaveManager';

export type SettingsQuality = 'low' | 'medium' | 'high' | 'ultra';
export interface Settings {
  quality: SettingsQuality; shadows: boolean; resolution: number; fov: number;
  sensitivity: number; invertY: boolean; cameraSway: number; /** Lean in and narrow the view a little during conversations. */ closeFraming: boolean; /** Scenes may turn the view until the player moves or looks for themselves. */ guidedLook: boolean; crouchToggle: boolean;
  master: number; ambience: number; effects: number; music: number; subtitlesLarge: boolean; showFps: boolean; adaptive: boolean;
  difficulty: DifficultyId; aimToggle: boolean; crosshair: boolean; awarenessHints: boolean; squadPanel: boolean; hudScale: number; hudOpacity: number; bindings: Bindings;
}
export const DEFAULT_SETTINGS: Settings = { quality: 'high', shadows: true, resolution: 1, fov: 75, sensitivity: 1, invertY: false, cameraSway: 1, closeFraming: true, guidedLook: true, crouchToggle: false, master: 0.8, ambience: 0.8, effects: 0.8, music: 0.55, subtitlesLarge: false, showFps: false, adaptive: true,
  difficulty: 'regular', aimToggle: false, crosshair: true, awarenessHints: true, squadPanel: true, hudScale: 1, hudOpacity: 1, bindings: DEFAULT_BINDINGS };

/** Keeps only known keys whose stored type matches, so old or damaged settings can never break start-up. */
export function sanitizeSettings(raw: unknown): Settings {
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  if (typeof raw === 'object' && raw) for (const [k, d] of Object.entries(DEFAULT_SETTINGS)) { const v = (raw as Record<string, unknown>)[k]; if (typeof v === typeof d && (typeof v !== 'number' || Number.isFinite(v))) out[k] = v; }
  const s = out as unknown as Settings, c = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  if (!['low', 'medium', 'high', 'ultra'].includes(s.quality)) s.quality = DEFAULT_SETTINGS.quality;
  s.fov = c(s.fov, 60, 100); s.sensitivity = c(s.sensitivity, 0.2, 3); s.resolution = c(s.resolution, 0.5, 1); s.cameraSway = c(s.cameraSway, 0, 1);
  if (!isDifficulty(s.difficulty)) s.difficulty = DEFAULT_SETTINGS.difficulty; s.hudScale = c(s.hudScale, 0.8, 1.3); s.hudOpacity = c(s.hudOpacity, 0.4, 1); s.bindings = sanitizeBindings(s.bindings);
  for (const k of ['master', 'ambience', 'effects', 'music'] as const) s[k] = c(s[k], 0, 1);
  return s;
}
interface Store extends Settings { hydrated: boolean; hydrate(): Promise<void>; update(p: Partial<Settings>): void; reset(): void }
const pick = (s: Store): Settings => sanitizeSettings(s);
export const useSettings = create<Store>((set, get) => ({
  ...DEFAULT_SETTINGS, hydrated: false,
  async hydrate() { set({ ...sanitizeSettings(await saveManager.loadSettings()), hydrated: true }); },
  update(p) { set(p); void saveManager.saveSettings(pick(get())); },
  reset() { set(DEFAULT_SETTINGS); void saveManager.saveSettings(pick(get())); },
}));
