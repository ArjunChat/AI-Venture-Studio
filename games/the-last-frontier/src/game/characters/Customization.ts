import type { CharacterId } from './CharacterData';

/** Everything a player can change. Values are option ids; unknown or missing ids fall back to the character's default. */
export interface Customization {
  uniform: string; vest: string; pack: string; headgear: string; belt: string; gloves: string; boots: string;
  scarf: string; knees: string; comms: string; hair: string; facialHair: string;
}
export type Slot = keyof Customization;
export interface Option { id: string; label: string }
const o = (...x: [string, string][]): Option[] => x.map(([id, label]) => ({ id, label }));
const YES = o(['none', 'Off'], ['on', 'On']);

export const SLOTS: { slot: Slot; label: string; group: 'Kit' | 'Uniform' | 'Appearance'; options: Option[] }[] = [
  { slot: 'uniform', label: 'Uniform', group: 'Uniform', options: o(['highland', 'Highland'], ['forest', 'Deodar'], ['arid', 'Scree'], ['slate', 'Slate'], ['olive', 'Plain olive'], ['night', 'Night']) },
  { slot: 'boots', label: 'Boots', group: 'Uniform', options: o(['brown', 'Brown'], ['black', 'Black'], ['tan', 'Tan']) },
  { slot: 'gloves', label: 'Gloves', group: 'Uniform', options: o(['none', 'None'], ['half', 'Fingerless'], ['full', 'Full']) },
  { slot: 'scarf', label: 'Scarf', group: 'Uniform', options: YES },
  { slot: 'vest', label: 'Vest', group: 'Kit', options: o(['none', 'None'], ['command', 'Command'], ['assault', 'Assault'], ['rig', 'Chest rig']) },
  { slot: 'pack', label: 'Pack', group: 'Kit', options: o(['none', 'None'], ['day', 'Day pack'], ['patrol', 'Patrol pack'], ['radio', 'Radio pack']) },
  { slot: 'belt', label: 'Belt', group: 'Kit', options: o(['plain', 'Plain'], ['kit', 'Pouches']) },
  { slot: 'headgear', label: 'Headgear', group: 'Kit', options: o(['none', 'None'], ['cap', 'Field cap'], ['helmet', 'Helmet'], ['beanie', 'Wool cap']) },
  { slot: 'comms', label: 'Headset', group: 'Kit', options: YES },
  { slot: 'knees', label: 'Knee pads', group: 'Kit', options: YES },
  { slot: 'hair', label: 'Hair', group: 'Appearance', options: o(['crop', 'Regulation crop'], ['swept', 'Swept'], ['bun', 'Tied bun']) },
  { slot: 'facialHair', label: 'Facial hair', group: 'Appearance', options: o(['clean', 'Stubble'], ['moustache', 'Moustache'], ['beard', 'Beard']) },
];

const base: Customization = { uniform: 'highland', vest: 'assault', pack: 'none', headgear: 'none', belt: 'kit', gloves: 'half', boots: 'brown', scarf: 'none', knees: 'none', comms: 'none', hair: 'crop', facialHair: 'clean' };
export const DEFAULT_OUTFITS: Record<CharacterId, Customization> = {
  aditya: { ...base, vest: 'command', headgear: 'none', comms: 'on', hair: 'swept', belt: 'plain' },
  nandita: { ...base, vest: 'rig', pack: 'day', gloves: 'half', hair: 'bun', scarf: 'on', belt: 'plain', boots: 'black' },
  rohan: { ...base, vest: 'assault', pack: 'patrol', knees: 'on', gloves: 'full', boots: 'tan' },
  vikram: { ...base, vest: 'rig', pack: 'radio', headgear: 'cap', scarf: 'on', facialHair: 'moustache' },
};
/** Options that make sense for a character. */
export function optionsFor(id: CharacterId, slot: Slot): Option[] {
  const all = SLOTS.find((s) => s.slot === slot)!.options;
  if (slot === 'hair') return all.filter((x) => (id === 'nandita' ? x.id === 'bun' : x.id !== 'bun'));
  if (slot === 'facialHair') return id === 'nandita' ? [] : all;
  return all;
}
/** Accepts anything, returns a complete and valid outfit. Stage 1 saves only carry `uniform`. */
export function sanitizeOutfit(id: CharacterId, raw: unknown): Customization {
  const out = { ...DEFAULT_OUTFITS[id] };
  if (typeof raw === 'object' && raw) for (const { slot } of SLOTS) { const v = (raw as Record<string, unknown>)[slot]; if (optionsFor(id, slot).some((x) => x.id === v)) out[slot] = v as string; }
  return out;
}
/** Kit worn by people who are not playable. */
export const NPC_OUTFITS: Record<string, Partial<Customization>> = {
  sentry: { ...base, vest: 'assault', headgear: 'turban', facialHair: 'full', knees: 'on', boots: 'black' },
  signaller: { ...base, vest: 'rig', headgear: 'beanie', comms: 'on', scarf: 'on', gloves: 'half', belt: 'plain', boots: 'black' },
  elder: { ...base, uniform: 'homespun', vest: 'none', belt: 'none', headgear: 'topi', gloves: 'none', scarf: 'on', facialHair: 'moustache' },
  dar: { ...base, vest: 'none', belt: 'plain', headgear: 'beanie', gloves: 'half', scarf: 'on', facialHair: 'beard' },
  karan: { ...base, uniform: 'sickroom', vest: 'none', belt: 'none', headgear: 'bandage', gloves: 'none', scarf: 'none' },
  pema: { ...base, uniform: 'maroon', vest: 'none', belt: 'none', headgear: 'none', gloves: 'none', scarf: 'on', hair: 'bun' },
  gonbo: { ...base, uniform: 'umber', vest: 'none', belt: 'none', headgear: 'beanie', gloves: 'none', scarf: 'on', facialHair: 'moustache' },
  pant: { ...base, uniform: 'homespun', vest: 'none', belt: 'none', headgear: 'none', gloves: 'none', scarf: 'on', facialHair: 'moustache' },
  sarita: { ...base, uniform: 'umber', vest: 'none', belt: 'none', headgear: 'none', gloves: 'none', scarf: 'on', hair: 'bun' },
  joshi: { ...base, vest: 'none', belt: 'none', headgear: 'none', gloves: 'none', scarf: 'on' },
  sanyal: { ...base, vest: 'none', belt: 'plain', headgear: 'none', gloves: 'none', scarf: 'none', hair: 'bun' },
  suri: { ...base, uniform: 'sickroom', vest: 'none', belt: 'none', headgear: 'none', gloves: 'none', scarf: 'on' },
  meher: { ...base, vest: 'none', belt: 'plain', headgear: 'beanie', gloves: 'half', scarf: 'on', hair: 'bun' },
  arvind: { ...base, vest: 'none', belt: 'plain', headgear: 'beanie', gloves: 'half', scarf: 'none', facialHair: 'beard' },
  lepcha: { ...base, vest: 'none', belt: 'plain', headgear: 'none', gloves: 'none', scarf: 'on' },
  tara: { ...base, uniform: 'maroon', vest: 'none', belt: 'none', headgear: 'none', gloves: 'none', scarf: 'on', hair: 'bun' },
  padma: { ...base, uniform: 'homespun', vest: 'none', belt: 'none', headgear: 'none', gloves: 'none', scarf: 'on', hair: 'bun' },
  balbir: { ...base, uniform: 'umber', vest: 'none', belt: 'none', headgear: 'topi', gloves: 'none', scarf: 'on', facialHair: 'beard' },
  karim: { ...base, uniform: 'homespun', vest: 'none', belt: 'none', headgear: 'topi', gloves: 'none', scarf: 'none', facialHair: 'beard' },
};

/** People without a uniform of ours, or without the rest of it. */
const CIVILIANS = new Set(['elder', 'karan', 'pema', 'gonbo', 'pant', 'sarita', 'suri', 'tara', 'padma', 'balbir', 'karim']);
/** Mesh parts to show for an outfit. `gear` parts are merged into a single draw. */
export function partsFor(model: string, c: Partial<Customization>): { body: string[]; gear: string[] } {
  const body = ['head', 'hands', 'eyes', 'brows', 'lashes', 'teeth', 'uniform', 'boots'], gear: string[] = [], civilian = CIVILIANS.has(model);
  const hat = c.headgear && c.headgear !== 'none';
  const hair = c.hair === 'crop' ? 'hair_crop' : 'hair_a';
  if (model !== 'sentry') body.push(hat ? `${hair}_under` : hair);
  if (c.hair === 'bun') body.push('hair_line'); else if (hair === 'hair_a' && !hat) body.push('hair_crop'); // short hair under the longer top keeps the scalp covered
  if (c.facialHair === 'moustache') body.push('mous'); else if (c.facialHair === 'beard') body.push('beard', 'mous'); else if (c.facialHair === 'full') body.push('beard_full', 'mous');
  gear.push('shafts'); if (!civilian) { gear.push('undershirt'); body.push('patch'); }
  if (c.vest && c.vest !== 'none') gear.push(`vest_${c.vest}`);
  if (c.pack && c.pack !== 'none') gear.push(`pack_${c.pack}`);
  if (c.belt && c.belt !== 'none') gear.push(c.belt === 'kit' && c.pack !== 'patrol' ? 'belt_kit' : 'belt'); // the bedroll sits where rear pouches would
  if (hat) gear.push(c.headgear!);
  if (c.comms === 'on') gear.push('headset');
  if (c.scarf === 'on') gear.push('scarf');
  if (c.knees === 'on') gear.push('knees');
  if (c.gloves && c.gloves !== 'none') gear.push(`gloves_${c.gloves}`);
  return { body, gear };
}
