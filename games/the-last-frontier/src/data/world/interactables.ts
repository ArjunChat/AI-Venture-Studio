import type { LivingState } from '../../game/story/StoryDirector';
/** Inspectable world objects. `y` is the height of the part one looks at, above the ground. NPC targets are registered by the NPCManager. */
export interface InteractableDef { id: string; label: string; verb: string; x: number; z: number; y: number; range?: number; /** Happens at once instead of opening a text. */ action?: boolean; /** Small, and part of something else that can be used: it has to be looked at itself. */ exact?: boolean; /** Taken, or of no more use. */ gone?(s: LivingState): boolean }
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
  { id: 'weapon_rack', label: 'Weapon Rack', verb: 'Choose from', x: 11.6, z: 65.6, y: 1, range: 2.4, action: true },
  { id: 'junction_ledger', label: 'Clipboard', verb: 'Read', x: 60.6, z: -42.4, y: 0.8, range: 2.2 },
  { id: 'junction_box', label: 'Uncharted Cable Junction', verb: 'Inspect', x: 55.8, z: -42.2, y: 0.8, range: 2.2 },
  { id: 'junction_generator', label: 'Generator', verb: 'Switch off', x: 47.6, z: -34.6, y: 0.4, range: 2.2, action: true },
  { id: 'junction_crate', label: 'Ammunition Crate', verb: 'Take from', x: 64.6, z: -48.2, y: 0.4, range: 2.2, action: true },
  // additions to Mission 01: nobody asks for these and nothing waits for them
  { id: 'gate_register', label: 'Gate Register', verb: 'Read', x: 8.6, z: 97.4, y: 1.2, range: 2 },
  { id: 'relay_sign', label: 'Enamel Sign', verb: 'Read', x: 106.42, z: -106.75, y: 1.76, range: 2.4 },
  { id: 'generator_tag', label: 'Steel Tag', verb: 'Read', x: 48.25, z: -34.95, y: 0.55, range: 1.8, exact: true },
];
