import type { Customization } from '../../game/characters/Customization';

/** What the men at the junction wear: grey uniforms without a patch, clean black boots and covered faces. The bodies are the ones already in memory; nobody is recognisable. */
export const CREW_LOOKS: Record<string, { model: string; outfit: Partial<Customization>; wrap: number }> = {
  crew_clerk: { model: 'elder', outfit: { uniform: 'slate', vest: 'none', belt: 'none', headgear: 'none', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'none', scarf: 'on' }, wrap: 0x4a4e55 },
  crew_young: { model: 'aditya', outfit: { uniform: 'slate', vest: 'rig', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half' }, wrap: 0x2f3438 },
  crew_older: { model: 'vikram', outfit: { uniform: 'slate', vest: 'assault', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'none' }, wrap: 0x3c4334 },
  crew_tall: { model: 'rohan', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x2b2d31 },

  // the men in Kuhasa, dressed for the cold: the same grey uniform, the same new boots
  search_lead: { model: 'vikram', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'moustache', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x494a42 },
  search_tall: { model: 'rohan', outfit: { uniform: 'slate', vest: 'rig', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full' }, wrap: 0x33383c },
  search_boy: { model: 'aditya', outfit: { uniform: 'slate', vest: 'none', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x57504a },
  yard_lead: { model: 'vikram', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'moustache', boots: 'black', gloves: 'none', scarf: 'on' }, wrap: 0x3f443c },
  yard_young: { model: 'signaller', outfit: { uniform: 'slate', vest: 'rig', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half' }, wrap: 0x2f3438 },
  yard_smoker: { model: 'rohan', outfit: { uniform: 'slate', vest: 'assault', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'none' }, wrap: 0x4a4e55 },
  yard_driver: { model: 'aditya', outfit: { uniform: 'slate', vest: 'none', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x2b2d31 },

  // the works yard and the cut in Devgarh: rain capes over the same grey, and tired men in them
  dep_gate: { model: 'vikram', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'moustache', boots: 'black', gloves: 'none', scarf: 'on' }, wrap: 0x4b4a40 },
  dep_light: { model: 'rohan', outfit: { uniform: 'slate', vest: 'rig', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full' }, wrap: 0x33383c },
  dep_loader: { model: 'signaller', outfit: { uniform: 'slate', vest: 'none', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x57504a },
  dep_clerk: { model: 'elder', outfit: { uniform: 'slate', vest: 'none', belt: 'none', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'none', scarf: 'on' }, wrap: 0x4a4e55 },
  dep_driver: { model: 'aditya', outfit: { uniform: 'slate', vest: 'none', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x3c4334 },
  dep_boy: { model: 'aditya', outfit: { uniform: 'slate', vest: 'none', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x5a4c42 },
  dep_extra: { model: 'rohan', outfit: { uniform: 'slate', vest: 'assault', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'none' }, wrap: 0x2b2d31 },
  road_old: { model: 'vikram', outfit: { uniform: 'slate', vest: 'none', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'moustache', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x54483c },
  road_mate: { model: 'signaller', outfit: { uniform: 'slate', vest: 'none', belt: 'plain', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'none', scarf: 'on' }, wrap: 0x3f443c },
  road_guard: { model: 'rohan', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full' }, wrap: 0x2f3438 },
  road_high: { model: 'aditya', outfit: { uniform: 'slate', vest: 'assault', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half' }, wrap: 0x33383c },
  chain_old: { model: 'vikram', outfit: { uniform: 'slate', vest: 'none', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'moustache', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x5a4c42 },
  chain_tall: { model: 'rohan', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x2f3438 },
  chain_flask: { model: 'signaller', outfit: { uniform: 'slate', vest: 'none', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x54483c },
  look_east: { model: 'aditya', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x3c4334 },
  look_west: { model: 'dar', outfit: { uniform: 'slate', vest: 'none', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'moustache', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x4a4038 },
  camp_gate: { model: 'vikram', outfit: { uniform: 'slate', vest: 'assault', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'moustache', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x2b2d31 },
  camp_second: { model: 'rohan', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x3f443c },
  camp_door: { model: 'elder', outfit: { uniform: 'slate', vest: 'none', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x54483c },
  camp_west: { model: 'aditya', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x33383c },
  camp_yard: { model: 'signaller', outfit: { uniform: 'slate', vest: 'assault', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x2f3438 },
  camp_tower: { model: 'dar', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x4d5a52 },
  camp_office: { model: 'rohan', outfit: { uniform: 'slate', vest: 'none', belt: 'plain', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'none', scarf: 'on' }, wrap: 0x4a4038 },
  mouth_chief: { model: 'vikram', outfit: { uniform: 'slate', vest: 'assault', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'moustache', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x2b2d31 },
  mouth_left: { model: 'aditya', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x3c4334 },
  mouth_right: { model: 'signaller', outfit: { uniform: 'slate', vest: 'rig', belt: 'kit', headgear: 'cap', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x3f443c },
  mouth_quiet: { model: 'dar', outfit: { uniform: 'slate', vest: 'none', belt: 'kit', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'full', scarf: 'on' }, wrap: 0x54483c },
  mouth_new: { model: 'rohan', outfit: { uniform: 'slate', vest: 'none', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'none', scarf: 'on' }, wrap: 0x5a4c42 },
};
