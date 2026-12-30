import type { LevelDef } from '../../game/world/Level';
import { buildWorldLayout } from '../../game/world/structures';
import { fbm, ridged, smoothstep } from '../../utils/math';
import { FORESTS, LOCATIONS, PADS, ROADS, SPAWN, WORLD } from '../world/layout';

const axis = (z: number) => 16 * Math.sin(z * 0.011) + 4;
/** A valley running north to south, closed by a headwall in the north and by ranges on both sides. */
function natural(x: number, z: number): number {
  const side = Math.abs(x - axis(z)), wall = Math.max(0, side - 82), head = Math.max(0, -z - 142);
  const r = Math.hypot(Math.max(0, side - 60), Math.max(0, -z - 60), Math.max(0, z - 420) * 0.8);
  let h = 14 + fbm(x * 0.011, z * 0.011, 4) * 9 + fbm(x * 0.05, z * 0.05, 3) * 1.5;
  h += Math.min(wall * 0.2 + (wall * wall) / 260, 90 + wall * 0.32) + Math.min((head * head) / 90, 110 + head * 0.28);
  const m = smoothstep(90, 980, r);
  h += m * (ridged(x * 0.00135 + 3.1, z * 0.00135 + 7.7, 6) * 900 - 60);
  h += smoothstep(60, 260, r) * ridged(x * 0.007, z * 0.007, 4) * 34;
  h -= smoothstep(180, 900, z) * 40;
  return h;
}

/** Mission 01, and the walk at the end of the campaign. */
export const SILENT_VALLEY: LevelDef = {
  id: 'silent_valley', name: 'Silent Valley', world: WORLD, pads: PADS, roads: ROADS, forests: FORESTS, locations: LOCATIONS, spawn: SPAWN, natural, build: buildWorldLayout,
  dressing: {
    lamps: [
      { at: [-20, 2.7, 62], color: 0xffd9a8, power: 16, reach: 11 }, { at: [111, 2.7, -105.4], base: [111, -106], color: 0xcfe4ff, power: 26, reach: 13 }, { at: [-44.6, 1.1, -44.6], base: [-45, -43], color: 0xff9a50, power: 5, reach: 7 },
    ],
    brazier: [6.6, 0.95, 92.4], arc: [103.2, 0.12, -101.2], flag: [-7.5, 50],
    smoke: [{ at: [-46.5, 5.6, -45], rate: 3.5, size: 0.9, alpha: 0.42, range: 220 }, { at: [-28.9, 0.9, 57.4], rate: 4, size: 0.35, alpha: 0.22, range: 60 }],
    mist: [[-150, -110], [-140, 10], [60, -170], [150, -60], [120, 140], [-110, 150], [10, -185]],
    sounds: { generator: [-28.9, 57.4], relay: [113.4, -108.5], fire: [6.6, 92.4] },
    menu: { eye: [4, 4.2, 125], eyeBase: [3, 126], look: [-9, 15, 30], lookBase: [0, 60], focus: [0, 86] }, compound: { x: -38, z: 27.5, w: 76, d: 67 },
  },
};
