import type { StructureBuilder } from '../../game/world/StructureBuilder';
import type { TerrainData } from '../../game/world/terrainData';

const loose = { solid: false } as const;
/**
 * The three small things Mission 01 puts into the valley for whoever looks. They belong to the mission and not to the ground: nothing here can be walked into,
 * and the valley itself stays exactly as later missions will find it.
 */
export function dressClues(b: StructureBuilder, t: TerrainData) {
  // gate house: a sloping shelf on the east wall, with the register open on it
  b.group('clue_register', 7.6, t.heightAt(0, 97) + 0.15, 97.4, 0, () => b.at(1.0, 0, 0, Math.PI / 2, () => {
    b.box('planks', [0.74, 0.035, 0.36], [0, 0.98, 0], { ...loose, r: [-0.2, 0, 0] }); for (const x of [-0.3, 0.3]) b.box('planks', [0.04, 0.3, 0.05], [x, 0.7, 0.14], loose);
    b.box('dark', [0.52, 0.014, 0.33], [0, 1.017, 0.0], { ...loose, r: [-0.2, 0, 0] });
  }));
  b.group('clue_register', 7.6, t.heightAt(0, 97) + 0.15, 97.4, 0, () => b.flat(['IN      OUT      SIGNED', '', '', ''], 0.48, 0.3, [1.0, 1.037, 0], -Math.PI / 2, -Math.PI / 2 + 0.2, 'register'));
  // relay bunker: beside the door, at the height where a sign would have been useful
  b.group('clue_sign', 111, t.heightAt(104, -104) + 0.16, -106, 0, () => { b.box('steel', [0.02, 0.44, 0.86], [-4.638, 1.4, -0.75], loose); b.sign(['KEY OUT BEFORE SH'], 0.82, 0.4, [-4.622, 1.62, -0.75], Math.PI / 2, 'enamel'); });
  // junction: wired to the frame of the generator
  b.group('clue_tag', 47.6, t.heightAt(47.6, -34.6), -34.6, 0.5, () => { b.bar('steel', [0.68, 0.72, 0.05], [0.73, 0.6, 0.05], 0.004, 4); b.bar('steel', [0.68, 0.72, -0.05], [0.73, 0.6, -0.05], 0.004, 4); b.box('steel', [0.006, 0.12, 0.2], [0.733, 0.49, 0], loose); b.sign(['HW 07'], 0.19, 0.11, [0.738, 0.55, 0], Math.PI / 2, 'tag'); });
}
