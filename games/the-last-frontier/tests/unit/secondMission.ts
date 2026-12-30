import { JUNCTION, JUNCTION_CREW } from '../../src/data/missions/mission01Encounter';
import { STORY_01 } from '../../src/data/missions/mission01Story';
import { SILENT_VALLEY_MISSION } from '../../src/data/missions/mission01Package';
import type { EncounterDef, MissionPackage } from '../../src/game/missions/MissionPackage';
import type { LevelDef } from '../../src/game/world/Level';
import { StructureBuilder } from '../../src/game/world/StructureBuilder';

/** A small invented mission on a small invented level. It shares nothing with the Silent Valley and exists only to show that the rules do not need it. */
const PLATEAU: LevelDef = {
  id: 'test_plateau', name: 'Test Plateau', world: { size: 160, cell: 2, limit: 72 }, pads: [], roads: [{ id: 'main', name: 'Track', width: 4, points: [[0, 70], [0, 0]] }], forests: [],
  locations: [{ id: 'fob', name: 'North edge', description: '', grid: '', x: 0, z: -60, radius: 12, discoverable: true }], spawn: { x: 0, z: 60, yaw: 0 }, natural: (x) => 50 + x * 0.02,
  build(t) { const b = new StructureBuilder(); b.group('hut', 20, t.heightAt(20, 0), 0, 0, () => b.box('stone', [4, 3, 4], [0, 0, 0])); return { builder: b, colliders: b.colliders, trees: [], rocks: [], props: [], wires: [], coils: [], footprints: [] }; },
  dressing: { lamps: [], smoke: [], mist: [], sounds: {}, menu: { eye: [0, 2, 60], eyeBase: [0, 60], look: [0, 2, 0], lookBase: [0, 0], focus: [0, 0] } },
};
const man = (id: string, x: number, z: number) => ({ ...JUNCTION_CREW[0], id, post: { x, z, yaw: 0, wait: 5 }, route: [] });
const group = (id: string, x: number, z: number, exit: { x: number; z: number }): EncounterDef => ({ ...JUNCTION, id, x, z, notice: 20, exit, crew: [man(`${id}_man`, x, z)], power: undefined, stores: undefined, errands: {}, record: { ...JUNCTION.record, place: undefined } });
export const WEST = group('west', -50, 0, { x: -50, z: -60 }), EAST = group('east', 50, 0, { x: 50, z: -60 });
export const SECOND: MissionPackage = {
  ...SILENT_VALLEY_MISSION, level: PLATEAU, cast: SILENT_VALLEY_MISSION.cast.filter((n) => n.id === 'squad' || n.id === 'fourth').map((n, i) => ({ ...n, x: 2 + i * 2, z: 60 })), objects: [], script: {}, squad: { after: null, bark: 'Ready.' }, encounters: [WEST, EAST], range: undefined, safe: undefined, armoury: undefined, radio: undefined, hands: {}, views: {},
  routines: Object.fromEntries(['squad', 'fourth'].map((id, i) => [id, { ...SILENT_VALLEY_MISSION.routines[id], stations: [{ place: 'the start', x: 2 + i * 2, z: 60, yaw: 0, wait: 99 }] }])),
  def: { id: 'test_mission', code: 'TEST', title: 'TEST', opening: [], debrief: [], nextHook: '', defeat: ['', ''], objectives: [{ id: 'cross', title: 'Cross', hint: '', goal: { type: 'enter', location: 'fob' } }],
    optional: [WEST, EAST].map((e) => ({ id: e.id, title: e.id, hint: '', opensAt: 'cross', goal: { type: 'inspect', object: `${e.id}_list` } })) },
  story: { ...STORY_01, topics: [], remarks: [], overheard: [], hints: {}, carried: [], found: {}, flags: {}, unarmed: {}, tick: undefined, gunfire: undefined, scripted: undefined, expects: undefined, open: undefined, inspected: undefined, notice: undefined, happened: undefined },
};
