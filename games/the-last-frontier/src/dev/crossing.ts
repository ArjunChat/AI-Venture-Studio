import type { MissionPackage } from '../game/missions/MissionPackage';
import type { LevelDef } from '../game/world/Level';
import { StructureBuilder } from '../game/world/StructureBuilder';
import { SILENT_VALLEY_MISSION as FIRST } from '../data/missions/mission01Package';

/**
 * A bare field with one hut and one objective, for testing the way from one mission to the next in the browser. It is not part of the campaign:
 * it is only fetched when the address contains `?debug&crossing`, and nothing in it is a preview of a later mission.
 */
const FIELD: LevelDef = {
  id: 'dev_field', name: 'Test Field', world: { size: 200, cell: 2, limit: 90 }, pads: [], roads: [{ id: 'main', name: 'Track', width: 4, points: [[0, 90], [0, 40], [0, -80]] }], forests: [],
  locations: [{ id: 'fob', name: 'Far Marker', description: '', grid: '', x: 0, z: -40, radius: 14, discoverable: true }], spawn: { x: 0, z: 60, yaw: 0 }, natural: (x, z) => 30 + Math.sin(x * 0.03) * 1.5 + Math.cos(z * 0.025) * 1.5 + Math.max(0, Math.hypot(x, z) - 95) * 0.45,
  build(t) { const b = new StructureBuilder(); b.group('hut', 14, t.heightAt(14, 20), 20, 0, () => { b.box('stone', [5, 2.6, 4], [0, 0, 0]); b.gable('slate', 5, 4, 1.2, 2.6); }); return { builder: b, colliders: b.colliders, trees: [], rocks: [], props: [], wires: [], coils: [], footprints: [] }; },
  dressing: { lamps: [], smoke: [], mist: [], sounds: {}, menu: { eye: [3, 2, 62], eyeBase: [3, 62], look: [0, 3, 0], lookBase: [0, 0], focus: [0, 40] } },
};
const pair = ['squad', 'fourth'], s = FIRST.story;
export const CROSSING: MissionPackage = {
  ...FIRST, level: FIELD, cast: FIRST.cast.filter((n) => pair.includes(n.id)).map((n, i) => ({ ...n, x: 2 + i * 2, z: 62 })), objects: [], dress: undefined, scenes: [], script: {}, squad: { after: null, bark: 'Ready.' }, encounters: [], range: undefined, safe: undefined, armoury: undefined, radio: undefined, hands: {}, views: {}, enter: undefined, leave: undefined,
  routines: Object.fromEntries(pair.map((id, i) => [id, { ...FIRST.routines[id], stations: [{ place: 'the start', x: 2 + i * 2, z: 62, yaw: 0, wait: 99 }] }])),
  def: { id: 'dev_crossing', code: 'TEST', title: 'TEST FIELD', opening: ['An empty field for testing the way from one mission to the next.'], debrief: ['The test is over.'], nextHook: '', defeat: ['', ''], objectives: [{ id: 'cross', title: 'Reach the far marker', hint: 'Walk north.', goal: { type: 'enter', location: 'fob' }, marker: { x: 0, z: -40 } }] },
  story: { ...s, topics: [], remarks: [], overheard: [], hints: {}, carried: [], found: {}, flags: {}, unarmed: {}, open: undefined, inspected: undefined, notice: undefined, scripted: undefined, expects: undefined, happened: undefined, gunfire: undefined, tick: undefined },
};
