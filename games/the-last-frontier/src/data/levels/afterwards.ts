import type { LevelDef } from '../../game/world/Level';
import { levelOf } from '../../game/world/Level';
import { DAYLIGHT, type Air } from '../../game/world/atmosphere';
import { buildWorldLayout, scatter, type WorldLayout } from '../../game/world/structures';
import { fbm, noise2, smoothstep } from '../../utils/math';
import { SILENT_VALLEY } from './silentValley';

/** Eight in the morning: the sun stands low over the eastern ridge, and the air has been washed. */
const MORNING: Air = {
  sun: { dir: [0.8, 0.42, -0.34], color: [1, 0.86, 0.68], power: 4.9 }, fill: { sky: 0xb2c4dc, ground: 0x69645a, power: 1.15 }, environment: 0.62, exposure: 1.08,
  haze: { ground: 0.0026, uniform: 0.0005, falloff: 0.034, base: 14, cool: [0.4, 0.48, 0.56], warm: [0.9, 0.78, 0.62], share: [0.06, 0.6] },
  sky: { low: [0.58, 0.65, 0.72], high: [0.14, 0.26, 0.44], glow: [0.98, 0.84, 0.66], band: [0.14, 0.7], halo: [1, 0.86, 0.66], disc: [0.45, 2], lit: [0.93, 0.89, 0.85], dark: [0.38, 0.42, 0.48], blush: [1, 0.78, 0.56], veil: [0.84, 0.8, 0.78], cloud: [0.5, 0.82, 0.6, 0.3], stars: 0 },
};
/** The same hour under a closed sky. */
const GREY: Air = {
  ...DAYLIGHT, sun: { dir: [0.5, 0.8, -0.3], color: [0.9, 0.95, 1], power: 1.7 }, fill: { sky: 0xb6bec8, ground: 0x6c6860, power: 1.75 }, environment: 0.7, exposure: 1.02,
  haze: { ground: 0.0024, uniform: 0.0006, falloff: 0.03, base: 17, cool: [0.46, 0.49, 0.52], warm: [0.55, 0.55, 0.54], share: [0.05, 0.25] },
  sky: { ...DAYLIGHT.sky, low: [0.56, 0.59, 0.62], high: [0.34, 0.39, 0.45], glow: [0.62, 0.63, 0.64], band: [0.1, 0.2], disc: [0, 0], lit: [0.66, 0.68, 0.71], dark: [0.38, 0.41, 0.45], blush: [0.62, 0.62, 0.62], cloud: [0.06, 0.34, 0.95, 0.6] },
};
const known = SILENT_VALLEY.locations.map((l) => ({ ...l, discoverable: false }));

/** The Silent Valley eleven days later, if the bank held or the lake went out by another way. */
export const VALLEY_AFTER: LevelDef = { ...SILENT_VALLEY, id: 'silent_valley_after', locations: known.map((l) => (l.id === 'village' ? { ...l, description: 'Hill settlement. People live here.' } : l)), light: { from: MORNING }, loading: ['Waiting for the morning', 'Lighting the stoves in Sonapani'] };

/** The top of what the lake left behind: gravel, silt and stones, higher where the outpost held it up. */
export const silt = (x: number, z: number) => 16.9 + smoothstep(-25, 40, z) * 2 - smoothstep(110, 190, z) * 2.4 - smoothstep(180, 900, z) * 40 + fbm(x * 0.035 + 9, z * 0.012, 3) * 1.1 + noise2(x * 0.21, z * 0.09) * 0.16;
const under = (x: number, z: number) => silt(x, z) - SILENT_VALLEY.natural(x, z);
/** The valley as it was, buried to its eaves. What stood in it stands where it always stood; only the ground has come up. */
function buried(t: Parameters<LevelDef['build']>[0]): WorldLayout {
  const w = buildWorldLayout(levelOf(SILENT_VALLEY).terrain), deep = (o: { x: number; y: number; z: number }) => t.heightAt(o.x, o.z) - o.y, lot = (o: { x: number; z: number }) => Math.abs(Math.sin(o.x * 12.9898 + o.z * 78.233) * 43758.5453) % 1, gone = w.trees.filter((o) => deep(o) > 0.5 && !(deep(o) < 4 && lot(o) < 0.16)), out = new Set(gone);
  const stones = scatter(t, { seed: 611, trees: 0, stray: 0, treeline: 0, rocks: 210, tries: [0, 4200], models: ['namaqualand_boulder_04', 'namaqualand_boulder_05', 'rock_07'], open: [] }).rocks.filter((o) => under(o.x, o.z) > 0.3 && Math.hypot(o.x + 54, o.z + 40) > 8);
  const own = (c: WorldLayout['colliders'][number]) => c.tag === 'tree' && gone.some((o) => Math.abs(o.x - c.pos[0]) < 0.01 && Math.abs(o.z - c.pos[2]) < 0.01);
  const Y = (o: { yaw: number }) => [0, Math.sin(o.yaw / 2), 0, Math.cos(o.yaw / 2)] as [number, number, number, number];
  const logs = gone.filter((o) => lot(o) > 0.84).slice(0, 34).map((o) => ({ model: 'dead_tree_trunk', x: o.x, z: o.z, yaw: 1.4 + lot(o) * 0.9, scale: 0.8 + lot(o) * 0.5, gy: t.heightAt(o.x, o.z) - 0.12 }));
  return { ...w, trees: w.trees.filter((o) => !out.has(o)), rocks: [...w.rocks, ...stones], props: [...w.props, ...logs], colliders: [...w.colliders.filter((c) => !own(c)), ...stones.filter((o) => o.model === 'namaqualand_boulder_04').map((o) => ({ half: [0.98 * o.s, 0.8 * o.s, 0.95 * o.s] as [number, number, number], pos: [o.x, o.y + 0.5 * o.s, o.z] as [number, number, number], quat: Y(o), tag: 'rock' as const }))] };
}
/** The Silent Valley eleven days after the lake came down all at once. */
export const VALLEY_BURIED: LevelDef = {
  ...SILENT_VALLEY, id: 'silent_valley_buried', natural: (x, z) => Math.max(SILENT_VALLEY.natural(x, z), silt(x, z)), build: buried, light: { from: GREY }, loading: ['Going down from the ridge', 'Clearing a way over the stones'],
  pads: SILENT_VALLEY.pads.filter((p) => p.id === 'comms' || p.id === 'observation').map((p) => ({ ...p, lift: levelOf(SILENT_VALLEY).terrain.heightAt(p.x, p.z) - Math.max(SILENT_VALLEY.natural(p.x, p.z), silt(p.x, p.z)) })), spawn: { x: 126.4, z: 22.4, yaw: Math.PI / 2 },
  roads: [{ id: 'main', name: 'Mountain Road', width: 2.6, points: [[62, -103], [76, -106], [98, -102]] }, { id: 'ridge', name: 'Ridge Trail', width: 1.3, points: [[84, 12], [90, 18], [112, 24], [128, 22]] }, { id: 'trodden', name: 'Trodden Path', width: 0.9, foot: true, points: [[84, 12], [58, 0], [20, -16], [-20, -30], [-48, -37]] }, { id: 'trodden2', name: 'Trodden Path', width: 0.9, foot: true, points: [[-40, -36], [-14, -64], [24, -92], [62, -103]] }],
  locations: known.map((l) => (l.id === 'village' ? { ...l, description: 'Roofs, and the tops of the trees.' } : l.id === 'fob' ? { ...l, description: 'The outpost, under two metres of silt.' } : l.id === 'observation' ? { ...l, description: 'The only post in the valley that is still manned.' } : l)),
  gravel: (x, z) => smoothstep(0, 0.7, under(x, z)) * (0.93 + noise2(x * 0.08, z * 0.03) * 0.07), plants: { treeline: [105, 100], bare: (x, z) => under(x, z) > -0.1, dry: 0.3 },
  dressing: { lamps: [SILENT_VALLEY.dressing.lamps[1]], smoke: [{ at: [122.4, 0.6, 27.4], rate: 3.5, size: 0.5, alpha: 0.3, range: 160 }], mist: [[-60, -40], [0, 60], [30, -80], [0, 0], [-10, 130], [60, -20]], sounds: { relay: [113.4, -108.5] }, menu: { eye: [120, 5, 18], eyeBase: [120, 18], look: [-20, 3, 0], lookBase: [-20, 0], focus: [20, 0] } },
};
