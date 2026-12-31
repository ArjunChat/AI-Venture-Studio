import { openDB, type IDBPDatabase } from 'idb';
import type { LocationId } from '../../data/world/layout';
import { CAMPAIGN, missionById } from '../../data/campaign/missions';
import { CODA } from '../../data/missions/coda';
import { parseCampaign, type CampaignSave } from '../campaign/CampaignState';
import { isCharacterId, type CharacterId } from '../characters/CharacterData';
import { sanitizeOutfit, type Customization } from '../characters/Customization';
import type { CombatSave } from '../missions/EncounterDirector';
import { parseCombat } from './combatSave';
import { isNewer, migrate, SAVE_VERSION } from './migrate';
import { parseWorld } from './worldSave';
import type { WorldSave } from '../story/WorldState';
import type { MissionProgress } from '../missions/types';
import type { PlayerSnapshot } from '../player/PlayerState';

export { SAVE_VERSION };
export interface SaveGame {
  version: number; savedAt: number; playSeconds: number;
  characterId: CharacterId; customization: Customization;
  player: PlayerSnapshot; mission: MissionProgress; discovered: LocationId[]; flags: string[];
  /** Added in Stage 3. Older saves do not have it and load without it. */ combat?: CombatSave; /** How high water stands that can rise. */ water?: Record<string, number>; /** Doors standing open. Added with the first-person build. */ doors?: string[]; /** What people remember and what has changed. Added in Stage 4. */ world?: WorldSave; /** Missions done and what lasts beyond them. Added with version 2. */ campaign: CampaignSave;
  /** A finished mission played again on the side. Kept apart from the campaign wherever it is stored. */ replay?: true;
}

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

/** Accepts structurally sound saves of any version so far. Anything else is treated as missing rather than crashing the game. Places and progress are checked against the mission they were saved in. */
export function parseSave(old: unknown): SaveGame | null {
  const raw = migrate(old); if (!raw || !isCharacterId(raw.characterId)) return null;
  const { player: p, mission: m } = raw, pkg = obj(m) && typeof m.missionId === 'string' ? missionById(m.missionId) : null; if (!pkg) return null; const { limit } = pkg.level.world;
  if (!obj(p) || !num(p.x, -limit, limit) || !num(p.z, -limit, limit) || !num(p.y, -50, 500) || !num(p.yaw, -10, 10) || !num(p.pitch, -2, 2) || !num(p.health, 0, 100) || !num(p.stamina, 0, 100)) return null;
  if (!obj(m) || typeof m.missionId !== 'string' || !num(m.index, 0, 99) || typeof m.finished !== 'boolean') return null;
  if (!strings(raw.discovered) || !strings(raw.flags) || !num(raw.savedAt, 0, 1e15) || !num(raw.playSeconds, 0, 1e9)) return null;
  const combat = parseCombat(raw.combat, limit), world = parseWorld(raw.world);
  return {
    ...(raw.replay === true ? { replay: true as const } : {}), ...(combat ? { combat } : {}), ...(world ? { world } : {}), ...(strings(raw.doors) ? { doors: raw.doors } : {}), ...(obj(raw.water) ? { water: Object.fromEntries((pkg.flood ?? []).flatMap((f) => { const v = (raw.water as Record<string, unknown>)[f.id]; return num(v, -20, 20) ? [[f.id, v]] : []; })) } : {}), version: SAVE_VERSION, savedAt: raw.savedAt, playSeconds: raw.playSeconds, characterId: raw.characterId,
    customization: sanitizeOutfit(raw.characterId, raw.customization),
    player: { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, health: Math.max(1, p.health), stamina: p.stamina } /* saves from before 0.4 also name a camera, which no longer means anything */,
    mission: { missionId: m.missionId, index: Math.min(Math.floor(m.index), pkg.def.objectives.length - 1), finished: m.finished, ...(strings(m.examined) && m.examined.length ? { examined: m.examined.slice(0, 200) } : {}) }, campaign: parseCampaign(raw.campaign, { missionId: m.missionId, finished: m.finished }, raw.playSeconds),
    discovered: raw.discovered.filter((d): d is LocationId => pkg.level.locations.some((l) => l.id === d)), flags: raw.flags,
  };
}

/** What was found when the game started. `trouble` says why the last save is not what is offered. */
export interface Recovered { save: SaveGame | null; trouble: 'damaged' | 'newer' | null }

/** IndexedDB key/value store with an in-memory fallback (private browsing, blocked storage). */
export class SaveManager {
  private db: Promise<IDBPDatabase | null>;
  private memory = new Map<string, unknown>();
  persistent = true;
  constructor(name = 'the-last-frontier') {
    this.db = (async () => openDB(name, 1, { upgrade: (d) => { d.createObjectStore('kv'); } }))().catch(() => { this.persistent = false; return null; });
  }
  private put(key: string, value: unknown) { return this.write({ [key]: value }); }
  /** Writes several entries together: either all of them arrive or none does. Undefined takes an entry away, and `clear` every entry whose key begins that way. */
  private async write(o: Record<string, unknown>, clear: string[] = []) {
    for (const k of [...this.memory.keys()]) if (clear.some((c) => k.startsWith(c))) this.memory.delete(k);
    for (const [k, v] of Object.entries(o)) if (v === undefined) this.memory.delete(k); else this.memory.set(k, structuredClone(v));
    const db = await this.db; if (!db) return false;
    try {
      const t = db.transaction('kv', 'readwrite'), work: Promise<unknown>[] = [];
      if (clear.length) for (const k of await t.store.getAllKeys()) if (typeof k === 'string' && clear.some((c) => k.startsWith(c))) work.push(t.store.delete(k));
      for (const [k, v] of Object.entries(o)) work.push(v === undefined ? t.store.delete(k) : t.store.put(v, k)); await Promise.all([...work, t.done]); return true;
    } catch { this.persistent = false; return false; }
  }
  private async get(key: string): Promise<unknown> {
    const db = await this.db;
    try { if (db) return await db.get('kv', key); } catch { /* fall through to memory */ }
    return this.memory.get(key);
  }
  // The mark inside a save decides where it goes, so a replay cannot be written over the campaign by any mistake of the caller.
  saveGame(s: SaveGame) { return this.put(s.replay ? 'replay' : 'save', s); }
  /** The last safe point. Kept beside the normal save, so a defeat never costs either. */
  saveCheckpoint(s: SaveGame) { return this.put(s.replay ? 'replay_checkpoint' : 'checkpoint', s); }
  private async load(key: string, replay: boolean) { const s = parseSave(await this.get(key)); return s && !!s.replay === replay ? s : null; }
  loadCheckpoint(replay = false) { return this.load(replay ? 'replay_checkpoint' : 'checkpoint', replay); }
  loadGame() { return this.load('save', false); }
  /**
   * The first moment of a mission: its save, its checkpoint and, in the campaign, a copy to replay it from later, all at once.
   * `from` is the finished save that led here and is kept as one backup. The first mission begins a new campaign, so what belonged to the last one goes.
   */
  begin(s: SaveGame, from?: SaveGame) {
    if (s.replay) return this.write({ replay: s, replay_checkpoint: s });
    return this.write({ save: s, checkpoint: s, [`start:${s.mission.missionId}`]: s, ...(from ? { before: from } : {}) }, s.mission.missionId === CAMPAIGN[0].def.id ? ['start:', 'before', 'replay'] : []);
  }
  /** The campaign as it was when a mission began. */
  async loadStart(mission: string) { const s = await this.load(`start:${mission}`, false); return s?.mission.missionId === mission ? s : null; }

  // --- replays, beside the campaign ---
  loadReplay() { return this.load('replay', true); }
  /** How the last finished replay of each mission ended. */
  async loadReplays(): Promise<Record<string, SaveGame>> { const all = await this.get('replay_done'), out: Record<string, SaveGame> = {}; if (obj(all)) for (const [k, v] of Object.entries(all)) { const s = parseSave(v); if (s?.replay && s.mission.finished && s.mission.missionId === k) out[k] = s; } return out; }
  /** Keeps the result of a finished replay, for comparison only. */
  async finishReplay(s: SaveGame) { if (!s.replay || !s.mission.finished) return false; return this.put('replay_done', { ...(await this.loadReplays()), [s.mission.missionId]: s }); }
  dropReplay() { return this.write({ replay: undefined, replay_checkpoint: undefined }); }
  /**
   * The game to continue, as it should be read once at the start, before anything is written.
   * The last save in the old format is kept untouched the first time it is seen. A save that cannot be read is set aside instead of being written over, and the last checkpoint is offered.
   */
  async recover(): Promise<Recovered> {
    const raw = await this.get('save'), save = await this.loadGame();
    if (save) { if ((raw as { version: number }).version === 1 && !(await this.get('backup_v1'))) await this.put('backup_v1', raw); return { save, trouble: null }; }
    if (raw === undefined || raw === null) return { save: null, trouble: null };
    await this.put('unreadable', raw); return isNewer(raw) ? { save: null, trouble: 'newer' } : { save: (await this.loadCheckpoint()) ?? (await this.latestStart()), trouble: 'damaged' };
  }
  /** The last resort: the beginning of the latest mission reached. */
  private async latestStart() { const all = await Promise.all([...CAMPAIGN, ...CODA].map((m) => this.loadStart(m.def.id))); return all.reverse().find((s) => s) ?? null; }
  async clearGame() { this.memory.delete('save'); const db = await this.db; try { await db?.delete('kv', 'save'); } catch { /* nothing stored */ } }
  saveSettings(s: unknown) { return this.put('settings', s); }
  loadSettings() { return this.get('settings'); }
  saveWardrobe(w: unknown) { return this.put('wardrobe', w); }
  loadWardrobe() { return this.get('wardrobe'); }
}
export const saveManager = new SaveManager();
