import type { EnemyDef } from '../../game/ai/EnemyBrain';
import type { EncounterDef, RangeDef } from '../../game/missions/MissionPackage';
import type { OptionalDef } from '../../game/missions/types';

/** Practice range inside the outpost: firing point, the box it may be used from, and the plates. */
export const RANGE: RangeDef & { x: number; z: number } = { x: 13.4, z: 69, optional: 'range', event: 'plates_done', watched: ['sentry', 'squad', 'fourth'], box: { x0: 10.5, x1: 16.6, z0: 66.6, z1: 71.6 }, plates: [{ id: 'plate_near', x: 24, z: 70.6 }, { id: 'plate_mid', x: 29.5, z: 67.6 }, { id: 'plate_far', x: 34.6, z: 69.6 }], radius: 0.24, height: 1.35 };
/** Weapons stay on safe inside the wire, apart from the range. */
export const SAFE_ZONE = { x: 0, z: 61, hx: 41, hz: 37 };
const JUNCTION_AT = { x: 58, z: -44 };

export const OPTIONAL_01: OptionalDef[] = [
  { id: 'range', title: 'Check your weapons on the range', hint: 'Draw a weapon at the firing point, aim, and hit all three plates.', opensAt: 'speak_squad', goal: { type: 'plates', count: 3 }, marker: { x: RANGE.x, z: RANGE.z } },
  { id: 'junction', title: 'Find out who is using the uncharted line', hint: 'Somebody is working in the open forest south of the relay road. Watch first. You can go round, go quietly or go in.', opensAt: 'locate_comms', goal: { type: 'inspect', object: 'junction_ledger' }, marker: JUNCTION_AT },
  { id: 'word', title: 'Find out where the people of Sonapani went', hint: 'You gave Dhanraj Negi your word. The men who took his neighbours keep careful records.', opensAt: 'explore', goal: { type: 'story' } },
  { id: 'word_home', title: 'Tell Dhanraj Negi', hint: 'Forty-one people, alive, at the old school in Devgarh. He is waiting by his hearth in Sonapani.', opensAt: 'explore', goal: { type: 'story' }, marker: { x: -51.5, z: -38.5 } },
  { id: 'report', title: 'Report what you have found', hint: 'The duty officer can put your finds next to what is already known. What you hold back will be noticed.', opensAt: 'explore', goal: { type: 'story' }, marker: { x: -10.5, z: 64.5 } },
  { id: 'recording', title: 'Decide who hears the recording', hint: 'The duty officer is waiting for you outside the command block.', opensAt: 'complete', goal: { type: 'story' }, marker: { x: -10.5, z: 64.5 } },
];

/** Four hired men in borrowed uniforms. The player never learns their names here, only what they look like. */
export const JUNCTION_CREW: EnemyDef[] = [
  { id: 'crew_clerk', name: 'Man with the clipboard', trait: 'Careful, short-sighted, first to leave', weapon: 'sidearm', nerve: 0.3, keen: 0.8, aim: 1.35, post: { x: 58.6, z: -41.2, yaw: 0, wait: 13 }, route: [{ x: 55.6, z: -46.4, yaw: -1.4, wait: 9 }, { x: 63.8, z: -44.6, yaw: -1.6, wait: 7 }],
    lines: { suspicious: 'Is that one of ours?', nothing: 'Nobody. Back to the list.', contact: 'You there! This is a restricted area!', cover: 'I am not paid for this.', retreat: 'Leave the papers! Go!', found: 'He is on the ground. Why is he on the ground?', power: 'Who switched that off?', missing: 'Hello? Somebody say something.' } },
  { id: 'crew_young', name: 'Young guard', trait: 'Sharp ears, unsteady hands', weapon: 'rifle', nerve: 0.5, keen: 1.2, aim: 1.25, post: { x: 50.4, z: -51, yaw: 0.6, wait: 6 }, route: [{ x: 57, z: -57.6, yaw: 0, wait: 7 }, { x: 67, z: -55.5, yaw: -0.7, wait: 6 }, { x: 57, z: -57.6, yaw: 0.2, wait: 4 }],
    lines: { suspicious: 'Did you hear that?', nothing: 'Goats. It is always goats.', contact: 'Stop! Stop where you are!', cover: 'They are shooting at us!', retreat: 'I am going. I am going!', found: 'Somebody is hurt over here!', power: 'The lamp has gone out!', missing: 'Where is everybody? Answer me!' } },
  { id: 'crew_older', name: 'Older man by the generator', trait: 'Steady, patient, hard to move', weapon: 'rifle', nerve: 0.8, keen: 1, aim: 0.85, post: { x: 51.8, z: -37.4, yaw: 1.6, wait: 12 }, route: [{ x: 45.6, z: -43.6, yaw: 1.5, wait: 8 }, { x: 56.4, z: -33.4, yaw: 3, wait: 8 }],
    lines: { suspicious: 'Quiet. Let me listen.', nothing: 'Nothing. Stay awake anyway.', contact: 'Contact, west side. Do not run about.', cover: 'Behind the bags. Now.', retreat: 'We are finished here. Walk, do not run.', found: 'Man down. Eyes open, all of you.', power: 'That generator again.', missing: 'Sound off. One at a time.', round: 'Keep them looking at you. I am going round.' } },
  { id: 'crew_tall', name: 'Tall man in the scarf', trait: 'Bored, dangerous when he is not', weapon: 'rifle', nerve: 0.65, keen: 0.95, aim: 1, post: { x: 67.4, z: -39.4, yaw: -1.5, wait: 11 }, route: [{ x: 63.6, z: -33.6, yaw: 3.1, wait: 9 }, { x: 69.6, z: -47.2, yaw: -1.2, wait: 6 }],
    lines: { suspicious: 'Hm.', nothing: 'Nothing.', contact: 'There!', cover: 'Moving.', retreat: 'Not worth it.', found: 'One of ours is down.', power: 'Go and look at it, somebody.', missing: 'Oi. Still alive over there?', round: 'Going round.' } },
];

export const JUNCTION: EncounterDef = {
  id: 'junction', ...JUNCTION_AT, notice: 66, exit: { x: 98, z: -26 }, crew: JUNCTION_CREW,
  /** Said on first sight, so the player knows what is there and what the choices are. */
  brief: {
    aditya: 'Four people, two rifles that I can see. We do not have to fight them. The relay road goes round.',
    nandita: 'Four of them, and a cable that is on none of my maps. There will be a log. I would rather read it than shoot over it.',
    rohan: 'Four men in our uniforms. Clean boots, all of them. Do we go in, or do we go round?',
    vikram: 'Look at the boots. Clean. Those are the men the old one spoke about. Watch them walk before you decide anything.',
  },
  hint: 'Crouch and stay in the trees to keep out of sight. Switching off their generator draws one of them away. Leaving them alone is allowed.',
  outcomes: {
    unseen: { title: 'Nobody knew you were there', text: 'The list was copied and put back. The men at the junction are still guarding it.' },
    seen: { title: 'Taken under their noses', text: 'They know somebody has read the list. No shot was fired at them.' },
    fought: { title: 'The junction was taken by force', text: 'The men who were hurt will live. Whoever pays them knows by now.' },
  },
  downed: 'He is breathing. Tie the arm, leave him for the column.',
  power: { object: 'junction_generator', place: 'generator' }, stores: { object: 'junction_crate', text: 'Magazines filled from their stores.' },
  errands: { junction_ledger: 'Copied. Dates, plate numbers, our own radio times. Somebody is keeping a diary of us.' },
  record: { decision: 'junction', place: 'junction', events: { unseen: 'crew_unseen', seen: 'crew_seen', fought: 'crew_fought', passed: 'crew_passed' } },
};
