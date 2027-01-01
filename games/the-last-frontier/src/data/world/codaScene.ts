import type { StructureBuilder } from '../../game/world/StructureBuilder';
import type { TerrainData } from '../../game/world/terrainData';
import type { InteractableDef } from './interactables';
import type { NPCDef } from './npcs';

const P = Math.PI, loose = { solid: false } as const;
/** Where things stand on the last morning, in the valley as it is or on what covers it. */
export interface Places { register: [number, number, number]; paper: [number, number, number]; names: [number, number, number]; chair: [number, number, number] }
export const HERE: Record<'after' | 'buried', Places> = {
  after: { register: [8.6, 97.4, 1.2], paper: [-20, 62, 1], names: [-60.5, -39.2, 1.3], chair: [-53.4, -36.6, 0.5] },
  buried: { register: [127.4, 24.6, 0.9], paper: [122.2, 19.4, 1.4], names: [-60.5, -39.2, 1.3], chair: [-53.4, -36.6, 0.5] },
};
export const objectsOf = (h: Places): InteractableDef[] => [
  { id: 'coda_register', label: 'Gate Register', verb: 'Read', x: h.register[0], z: h.register[1], y: h.register[2], range: 2.2 },
  { id: 'coda_paper', label: 'What They Say', verb: 'Read', x: h.paper[0], z: h.paper[1], y: h.paper[2], range: 3 },
  { id: 'coda_names', label: 'Apple Wood', verb: 'Read', x: h.names[0], z: h.names[1], y: h.names[2], range: 3 },
  { id: 'coda_chair', label: 'Chair', verb: 'Look at', x: h.chair[0], z: h.chair[1], y: h.chair[2], range: 2.4 },
];
export const CAST_CODA = (buried: boolean): NPCDef[] => [
  { id: 'sentry', label: 'Naik Harpreet Sodhi', ...(buried ? { x: 122.6, z: 23.6, yaw: -P / 2 } : { x: 3.6, z: 98.4, yaw: P }), model: 'sentry', gender: 'm' },
  { id: 'signaller', label: 'Stanzin Wangdus', x: 102.4, z: -99.8, yaw: 1.1, model: 'signaller', gender: 'm' },
  { id: 'officer', label: '', x: -10.5, z: 64.5, yaw: -1.9, role: 'officer' }, { id: 'squad', label: '', x: -48, z: -34, yaw: 1.2, role: 'squad' }, { id: 'fourth', label: '', x: 7, z: 90.6, yaw: 0.8, role: 'fourth' },
  { id: 'elder', label: 'Dhanraj Negi', x: -51.5, z: -38.5, yaw: -1.9, model: 'elder', gender: 'm' }, { id: 'sarita', label: 'Sarita Negi', x: -63.8, z: -40.2, yaw: -0.6, model: 'sarita', gender: 'f' },
  { id: 'pant', label: 'Ishwar Pant', x: -11.6, z: 57.2, yaw: -1.2, model: 'pant', gender: 'm' },
];
/** What the mission sets down in the valley. */
export const dressCoda = (h: Places, buried: boolean) => (b: StructureBuilder, t: TerrainData) => {
  const at = (n: string, x: number, z: number, yaw: number, f: () => void) => b.group(n, x, t.heightAt(x, z), z, yaw, f), [nx, nz] = h.names, seven = ['MOHAN NEGI', 'TASHI NAMGYAL', 'IQBAL HUSSAIN', 'SURESH KOLI', 'BIR BAHADUR', 'JOGINDER PAL', 'ANTHONY DAS'];
  // the board: a plank of apple wood between two posts, facing whoever comes up from the road
  at('coda_board', nx, nz, 0, () => {
    for (const x of [-0.72, 0.72]) b.box('planks', [0.1, 2, 0.1], [x, -0.1, 0], loose); b.box('planks', [1.34, 1.24, 0.05], [0, 0.62, 0], loose); b.sign(seven, 1.2, 0.98, [0, 1.3, 0.035], 0, 'burnt'); b.bar('steel', [-0.9, 1.72, 0.02], [-0.72, 1.72, 0.02], 0.012, 5);
    b.box('planks', [1.5, 0.06, 0.34], [0, 0.3, 0.2], loose);
  });
  for (const [id, name] of [['aditya', 'A. MENON'], ['nandita', 'N. RAO'], ['rohan', 'R. DESHMUKH'], ['vikram', 'V. RAWAT']] as const) at(`coda_eighth@eighth_${id}`, nx, nz, 0, () => b.sign([name], 1.2, 0.15, [0, 0.72, 0.037], 0, 'burnt'));
  at('coda_nine@nine_more', nx + 1.7, nz, -0.2, () => { for (const x of [-0.5, 0.5]) b.box('planks', [0.08, 1.7, 0.08], [x, -0.1, 0], loose); b.box('planks', [1, 0.8, 0.05], [0, 0.7, 0], loose); b.sign(['KAMLA DEVI', 'LOBSANG DOLMA', 'RINCHEN', 'JAGDISH NEGI', 'PREMA NEGI', 'OLD TSERING', 'ANGMO', 'SOHAN LAL', 'HIS BROTHER'], 0.9, 0.74, [0, 1.1, 0.035], 0, 'burnt'); });
  const lamp = (x: number, y: number, z: number, lit: boolean) => { b.cyl('steel', 0.055, 0.065, 0.09, [x, y, z], 8); b.cyl(lit ? 'lamp' : 'glass', 0.045, 0.045, 0.11, [x, y + 0.09, z], 8); b.cyl('steel', 0.03, 0.055, 0.05, [x, y + 0.2, z], 8); };
  at('coda_lamp@lamp_home', nx, nz, 0, () => lamp(-0.88, 1.46, 0.04, true)); at('coda_lamps@lamps_up', nx, nz, 0, () => { for (let i = 0; i < 7; i++) lamp(-0.6 + i * 0.2, 0.36, 0.2, i === 2); });
  at('coda_jars@jars', nx, nz, 0, () => { for (let i = 0; i < 7; i++) { b.cyl('glass', 0.04, 0.04, 0.1, [-0.6 + i * 0.2, 0.36, 0.2], 8); b.cyl('lamp', 0.014, 0.014, 0.05, [-0.6 + i * 0.2, 0.37, 0.2], 6); } });
  // the chair, outside
  at('coda_chair', h.chair[0], h.chair[1], 2.4, () => { b.box('planks', [0.46, 0.04, 0.44], [0, 0.44, 0], loose); b.box('planks', [0.46, 0.5, 0.04], [0, 0.48, -0.2], loose); for (const x of [-0.2, 0.2]) for (const z of [-0.18, 0.18]) b.box('planks', [0.045, 0.44, 0.045], [x, 0, z], loose); b.cyl('steel', 0.03, 0.03, 0.05, [0.2, 0.2, 0.18], 6); });
  if (!buried) { b.group('coda_paper', -20, t.heightAt(-20, 62) + 0.32, 62, 0, () => { b.flat(['ORDER OF THE DAY', '', '', ''], 0.3, 0.42, [0.1, 1.09, 0.4], 0.2, -Math.PI / 2, 'register'); b.flat(['REPORT', '', ''], 0.3, 0.42, [0.52, 1.092, 0.34], -0.15, -Math.PI / 2, 'register'); }); return; }
  // the post on the ridge: a table with the register, a board with what has come from Sector, and tents for whoever has nothing else
  at('coda_table', 127.4, 24.6, 0.3, () => { b.box('planks', [0.9, 0.05, 0.6], [0, 0.72, 0]); for (const x of [-0.38, 0.38]) for (const z of [-0.24, 0.24]) b.box('planks', [0.05, 0.72, 0.05], [x, 0, z], loose); b.flat(['IN      OUT      SIGNED', '', ''], 0.46, 0.32, [0, 0.775, 0], 0.1, -Math.PI / 2, 'register'); });
  at('coda_notice', h.paper[0], h.paper[1], 0.35, () => { for (const x of [-0.5, 0.5]) b.box('planks', [0.08, 1.9, 0.08], [x, -0.1, 0], loose); b.box('planks', [1.1, 0.8, 0.04], [0, 0.98, 0], loose); b.sign(['REPORT', '', '', ''], 0.36, 0.5, [-0.24, 1.4, 0.03], 0.03, 'register'); b.sign(['LIST', '', '', ''], 0.36, 0.46, [0.24, 1.38, 0.03], -0.04, 'register'); });
};
