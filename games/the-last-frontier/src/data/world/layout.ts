/** Geographic layout of the Silent Valley. World axes: +X east, +Z south, metres. The game reads it through data/levels/silentValley.ts. */
export type Vec2 = [number, number];

export const WORLD = { size: 400, cell: 2, limit: 188 };

export interface Pad { id: string; x: number; z: number; hx: number; hz: number; falloff: number; lift: number; blend: number; /** How much bare earth shows, 0 to 1. Fully trodden unless said otherwise. */ dirt?: number }
export const PADS: Pad[] = [
  { id: 'fob', x: 0, z: 61, hx: 40, hz: 35, falloff: 16, lift: 0.4, blend: 1 },
  { id: 'village', x: -60, z: -46, hx: 26, hz: 22, falloff: 18, lift: 1.5, blend: 0.86, dirt: 0.75 },
  { id: 'comms', x: 104, z: -104, hx: 21, hz: 18, falloff: 26, lift: 2, blend: 1 },
  { id: 'observation', x: 130, z: 22, hx: 10, hz: 9, falloff: 24, lift: 9, blend: 1 },
  { id: 'clearing', x: -122, z: 56, hx: 7, hz: 7, falloff: 10, lift: 0, blend: 0.8, dirt: 0.3 },
];

export interface Road { id: string; name: string; width: number; points: Vec2[]; /** Worn into the grass by feet instead of laid with stone. */ foot?: boolean }
export const ROADS: Road[] = [
  { id: 'main', name: 'Mountain Road', width: 3.1, points: [[10, 199], [5, 160], [1, 124], [0, 96], [0, 78], [0, 44], [0, 26], [-6, 0], [-24, -24], [-32, -48], [-26, -76], [2, -98], [40, -110], [76, -106], [98, -102]] },
  { id: 'forest', name: 'Forest Trail', width: 1.3, points: [[-29, -34], [-56, -14], [-84, 6], [-104, 32], [-120, 54]] },
  { id: 'ridge', name: 'Ridge Trail', width: 1.3, points: [[-3, 8], [28, 2], [62, 4], [90, 18], [112, 24], [128, 22]] },
];

export interface Forest { x: number; z: number; rx: number; rz: number; density: number }
export const FORESTS: Forest[] = [
  { x: -128, z: 44, rx: 56, rz: 62, density: 1 },
  { x: -126, z: -92, rx: 52, rz: 50, density: 0.75 },
  { x: 78, z: -38, rx: 34, rz: 26, density: 0.5 },
  { x: 128, z: 120, rx: 56, rz: 54, density: 0.7 },
  { x: -92, z: 148, rx: 50, rz: 34, density: 0.55 },
  { x: 20, z: -160, rx: 74, rz: 26, density: 0.7 },
];

export type LocationId = 'fob' | 'briefing' | 'village' | 'forest' | 'comms' | 'observation' | 'road'
  | 'coldfire' | 'cutting' | 'ledge' | 'spine' | 'listening' | 'bunks' | 'orderly' | 'sickroom' | 'machines' | 'gauges' | 'drawings' | 'lowgallery' | 'wetchamber' | 'gaugegallery'
  | 'roadhead' | 'cairn' | 'camp' | 'gauge' | 'bridge' | 'settlement' | 'clinic' | 'hide' | 'cache'
  | 'kitchen' | 'school' | 'bazaar' | 'stand' | 'mill' | 'floors' | 'terraces' | 'cut' | 'depot' | 'depot_office' | 'cold_store'
  | 'gallery_one' | 'gauge_end' | 'core_shed' | 'relay_hut' | 'office_five' | 'crest' | 'lookout' | 'chain' | 'stairfoot' | 'shed' | 'works'
  | 'wet_side' | 'valves' | 'staff' | 'the_cut' | 'hood' | 'headworks' | 'moraine';
export interface WorldLocation { id: LocationId; name: string; grid: string; x: number; z: number; radius: number; description: string; discoverable: boolean }
/** Ordered from most to least specific: the first match wins. */
export const LOCATIONS: WorldLocation[] = [
  { id: 'briefing', name: 'Briefing Room', grid: 'TV-0160', x: -20, z: 62, radius: 6.4, description: 'Command block, Forward Operating Base Trishul Point.', discoverable: false },
  { id: 'fob', name: 'FOB Trishul Point', grid: 'TV-0061', x: 0, z: 61, radius: 41, description: 'Task Force Vajradhar staging base on the valley floor.', discoverable: true },
  { id: 'village', name: 'Sonapani Settlement', grid: 'TV-6046', x: -60, z: -46, radius: 32, description: 'Hill settlement evacuated nine days ago.', discoverable: true },
  { id: 'comms', name: 'Relay Station Himshikhar', grid: 'TV-1410', x: 104, z: -104, radius: 24, description: 'Regional communications relay. Silent since the first incident.', discoverable: true },
  { id: 'observation', name: 'Observation Post Garuda', grid: 'TV-3022', x: 130, z: 22, radius: 15, description: 'Ridge-line overwatch of the whole valley.', discoverable: true },
  { id: 'forest', name: 'Deodar Forest', grid: 'TV-2244', x: -118, z: 46, radius: 40, description: 'Dense conifer slope. Last known heading of the recon team.', discoverable: true },
  { id: 'road', name: 'Mountain Road', grid: 'TV-0412', x: 4, z: 140, radius: 48, description: 'The only motorable route into the valley.', discoverable: false },
];

export const SPAWN = { x: 5.5, z: 156, yaw: 0.05 };
