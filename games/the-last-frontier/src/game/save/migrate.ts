import { newCampaign } from '../campaign/CampaignState';

export const SAVE_VERSION = 2;
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One step per format, each pure: the old save is never changed. */
const STEPS: Record<number, (s: Record<string, unknown>) => Record<string, unknown>> = {
  /** 0.1.0 to 0.5.0. There was one mission, so it is the current one, and it is complete if it was finished. */
  1: (s) => { const m = obj(s.mission) ? s.mission : {}, id = String(m.missionId); return { ...s, version: 2, campaign: { ...newCampaign(id), completed: m.finished === true ? [{ id, at: s.playSeconds }] : [] } }; },
};
/** Brings a save up to the current format. Null when it is no save, or comes from a newer game. */
export function migrate(raw: unknown): Record<string, unknown> | null {
  if (!obj(raw) || typeof raw.version !== 'number') return null; let s = raw;
  while (s.version !== SAVE_VERSION) { const step = STEPS[s.version as number]; if (!step) return null; s = step(s); }
  return s;
}
export const isNewer = (raw: unknown) => obj(raw) && typeof raw.version === 'number' && raw.version > SAVE_VERSION;
