import type { CharacterId } from '../../game/characters/CharacterData';
import type { IntelId } from '../story/intel';
import type { DialogueChoice, DialogueContext, DialogueLine } from './mission01';

/** Shorthand shared by the conversations of the later missions. */
export type Extra = Omit<DialogueLine, 'speaker' | 'text'>;
export const by = <T,>(ctx: { player: CharacterId }, map: Partial<Record<CharacterId, T>>, or: T) => map[ctx.player] ?? or;
export const say = (speaker: string, text: string, x: Extra = {}): DialogueLine => ({ speaker, text, ...x });
export const note = (text: string, x: Extra = {}): DialogueLine => ({ speaker: 'Observation', text, ...x });
export const pick = (label: string, effect: DialogueChoice['effect'], ...reply: DialogueLine[]): DialogueChoice => ({ label, effect, reply });
export const knows = (c: DialogueContext, i: IntelId) => !!c.story?.has(i);
/** Lines that are only there while something holds. */
export const when = (yes: unknown, ...lines: DialogueLine[]) => (yes ? lines : []);
/** The name of one of the four, by which part they play today. Null if it is the player. */
export function nameOf(c: DialogueContext, id: CharacterId): string | null { return c.officer === id ? c.officerName : c.squad === id ? c.squadName : c.fourth === id ? c.fourthName ?? null : null; }
export const beside = (c: DialogueContext, id: CharacterId) => c.squad === id || c.fourth === id;
