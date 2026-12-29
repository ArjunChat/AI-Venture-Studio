import { create } from 'zustand';
import { CHARACTERS } from '../data/characters/characters';
import type { CharacterId } from '../game/characters/CharacterData';
import { DEFAULT_OUTFITS, sanitizeOutfit, type Customization, type Slot } from '../game/characters/Customization';
import { saveManager } from '../game/save/SaveManager';

type Outfits = Record<CharacterId, Customization>;
/** Chosen outfits. Kept apart from the mission save: editing one here never touches progress. */
interface Wardrobe { outfits: Outfits; hydrate(): Promise<void>; choose(id: CharacterId, slot: Slot, value: string): void; reset(id: CharacterId): void }
export const sanitizeWardrobe = (raw: unknown): Outfits => Object.fromEntries(CHARACTERS.map((c) => [c.id, sanitizeOutfit(c.id, typeof raw === 'object' && raw ? (raw as Record<string, unknown>)[c.id] : null)])) as Outfits;
export const useWardrobe = create<Wardrobe>((set, get) => {
  const store = (id: CharacterId, c: Customization) => { const outfits = { ...get().outfits, [id]: sanitizeOutfit(id, c) }; set({ outfits }); void saveManager.saveWardrobe(outfits); };
  return {
    outfits: sanitizeWardrobe(null),
    async hydrate() { set({ outfits: sanitizeWardrobe(await saveManager.loadWardrobe()) }); },
    choose(id, slot, value) { store(id, { ...get().outfits[id], [slot]: value }); },
    reset(id) { store(id, DEFAULT_OUTFITS[id]); },
  };
});
