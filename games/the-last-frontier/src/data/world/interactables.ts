/** Inspectable world objects. `y` is an offset above the ground. NPC targets are registered by the NPCManager. */
export interface InteractableDef { id: string; label: string; verb: string; x: number; z: number; y: number; range?: number }
export const INTERACTABLES: InteractableDef[] = [
  { id: 'briefing_table', label: 'Terrain Board', verb: 'Study', x: -20, z: 62, y: 1, range: 3.2 },
  { id: 'command_laptop', label: 'Signals Log', verb: 'Read', x: -24.2, z: 59.4, y: 1, range: 2 },
  { id: 'relay_console', label: 'Relay Console', verb: 'Access', x: 113.4, z: -108.5, y: 1, range: 2.6 },
  { id: 'severed_cable', label: 'Severed Trunk Cable', verb: 'Inspect', x: 103.2, z: -100.6, y: 0, range: 2.6 },
  { id: 'binoculars', label: 'Field Binoculars', verb: 'Look through', x: 127.4, z: 21.5, y: 1.2, range: 2 },
  { id: 'op_log', label: 'Sentry Log', verb: 'Read', x: 131.6, z: 24.4, y: 0.4, range: 2 },
  { id: 'recon_pack', label: 'Abandoned Pack', verb: 'Search', x: -125.4, z: 57.4, y: 0.3, range: 2.6 },
  { id: 'recon_fire', label: 'Cold Fire Ring', verb: 'Inspect', x: -120.3, z: 55.6, y: 0.2, range: 2 },
  { id: 'village_well', label: 'Settlement Well', verb: 'Inspect', x: -60, z: -44, y: 0.6, range: 2.8 },
  { id: 'village_hearth', label: 'Hearth', verb: 'Inspect', x: -44, z: -45.4, y: 0.5, range: 2.4 },
  { id: 'fallen_pole', label: 'Fallen Power Line', verb: 'Inspect', x: -14, z: -82, y: 0.5, range: 3.4 },
];
