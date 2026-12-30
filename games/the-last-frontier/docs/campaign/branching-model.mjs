/* global console, process */
// Executable specification of the Stage 5 branch rules. A design aid, not game code: nothing imports it.
// Walks every combination of the choices below and checks that no route is a dead end and every ending can be reached.
// Run: node docs/campaign/branching-model.mjs

/** Steps in story order. Each returns the answers available to a campaign so far. */
export const STEPS = [
  // Mission 01, as saved today
  ['junction', () => ['unseen', 'seen', 'fought', 'passed']],
  ['wounded', (s) => (s.junction === 'fought' ? ['treated', 'left'] : ['none'])],
  ['elder', () => ['open', 'closed']], // whether Dhanraj Negi would open his door, from his trust and what was said
  // Mission 02
  ['briefing', () => ['open', 'guarded']],
  ['stanzin', () => ['vouched', 'relieved']],
  ['dar', (s) => ['called', 'clinic', ...(s.elder === 'open' ? ['sheltered'] : [])]],
  // Mission 03
  ['shaft', () => [true, false]], // first chance: the draught, the lamp flame and the gap in the wall plan
  ['gallery_two', () => [true, false]], // drawing read by exploring
  ['pant', () => ['working', 'held', 'arrested']],
  ['water', () => ['door', 'archive']],
  // Mission 04
  ['order', () => ['obeyed', 'refused', 'in_writing']],
  ['shelter', (s) => (s.order === 'obeyed' ? ['home'] : ['school', 'ridge'])],
  ['truth', () => ['told', 'calmed']],
  ['lepcha', () => ['freed', 'left']],
  ['guard', () => ['stays', 'nobody']], // one of the four stays with the villagers
  // Mission 05
  ['shaft_late', (s) => (s.shaft ? ['known'] : [true, false])], // second chance: Meher's air readings and the warm hole in the snow
  ['drawing', (s) => (knows(s) && pantThere(s) ? ['shown', 'withheld'] : ['none'])],
  ['warning', (s) => ['silent', 'opened', ...(s.stanzin === 'vouched' && s.junction !== 'passed' ? ['line'] : [])]],
  ['works', () => ['certificate', 'crew']],
  // Mission 06
  ['finale', (s) => [...(pantThere(s) ? ['release'] : []), holds(s) ? 'hold' : 'close', 'leave']],
];

export const knows = (s) => s.gallery_two || s.water === 'archive';
/** Sanyal needs something she cannot file away: a stamped original, or a witness she met herself after a frank briefing. */
export const stance = (s) => (s.order === 'refused' ? 'against' : s.order === 'in_writing' && (s.water === 'archive' || (s.briefing === 'open' && s.dar === 'clinic')) ? 'ally' : 'bound');
/** Door Four is shut and nothing has sprung it. Otherwise somebody has to wind it shut again. */
export const holds = (s) => s.water === 'door' && s.warning !== 'opened';
export const pantThere = (s) => s.pant !== 'arrested' || stance(s) === 'ally';
export const approaches = (s) => [...(s.water === 'door' ? ['gauge gallery'] : []), ...(s.elder === 'open' && s.pant !== 'arrested' ? ['stair'] : []), 'road'];
/** The account that survives needs something written and somebody who will say it aloud. */
export const record = (s) => { const written = s.water === 'archive' || s.works === 'certificate', voice = s.dar === 'sheltered' || s.lepcha === 'freed' || stance(s) === 'ally'; return written && voice ? 'public' : written || voice ? 'disputed' : 'sealed'; };
/** How the last person gets out after winding the door shut from the wet side. */
export const wayOut = (s) => (s.shaft ? 'cleared' : s.shaft_late === true || pantThere(s) ? 'known' : 'unknown');
export const written = (s) => [...(s.water === 'archive' ? ['originals'] : []), ...(s.works === 'certificate' ? ['certificate'] : [])];
/** If the water comes: people on the ridge are out of its way. Below, warned AND told the truth, they leave in time. One of the two, or one of us beside them, and they leave late. */
export const civilians = (s, flood) => { if (!flood || s.shelter === 'ridge') return 'safe'; const warned = s.warning !== 'silent', told = s.truth === 'told'; return warned && told ? 'moved in time' : warned || told || s.guard === 'stays' ? 'moved late, injured' : 'lives lost'; };
export function ending(s) {
  const flood = s.finale === 'leave' || (s.finale === 'release' && s.drawing !== 'shown'), id = s.finale === 'release' && !flood ? 'A' : s.finale === 'hold' ? 'B' : 'C';
  return {
    ending: id, civilians: civilians(s, flood), valley: { A: 'lake gone, lower fields lost', B: 'whole, under a watched lake' }[id] ?? (flood ? 'drowned' : 'whole, door shut for good'),
    lastPerson: s.finale !== 'close' ? 'nobody asked' : { cleared: 'walks out', known: 'injured', unknown: 'lost' }[wayOut(s)], evidence: written(s).join(' + ') || 'none', known: record(s),
  };
}
/** What must hold in every campaign. */
function check(s, e) {
  const say = (ok, why) => { if (!ok) throw new Error(`${why}: ${JSON.stringify(s)} -> ${JSON.stringify(e)}`); }, died = e.civilians === 'lives lost' || e.lastPerson === 'lost';
  say(e.ending === 'C' || !died, 'somebody died in A or B'); say(e.ending !== 'A' || s.drawing === 'shown', 'a safe release without the drawing'); say(e.ending !== 'B' || (s.water === 'door' && s.warning !== 'opened'), 'held a door that is open');
  say(e.lastPerson !== 'lost' || (!s.shaft && !s.shaft_late && !pantThere(s)), 'a death with a known way out'); say(e.civilians !== 'lives lost' || (s.warning === 'silent' && s.truth === 'calmed' && s.guard === 'nobody' && s.shelter !== 'ridge'), 'villagers died although somebody had prepared them');
  say(e.known !== 'public' || (e.evidence !== 'none' && (s.dar === 'sheltered' || s.lepcha === 'freed' || stance(s) === 'ally')), 'public without paper and voice'); say(e.known !== 'sealed' || e.evidence === 'none', 'sealed although a paper survived'); say((e.valley === 'drowned') === (s.finale === 'leave' || (s.finale === 'release' && s.drawing !== 'shown')), 'valley and finale disagree');
  return died;
}

const count = (o, k) => { o[k] = (o[k] ?? 0) + 1; }, tally = {}, variants = new Set(), reach = {}, ways = {}, options = {}; let total = 0, deaths = 0, cornered = 0, finales = 0;
function walk(i, s) {
  if (i === STEPS.length) { total++; const e = ending(s); if (check(s, e)) deaths++; count(tally, e.ending); variants.add([s.finale, ...Object.values(e)].join(' / ')); return new Set([e.ending]); }
  const [k, f] = STEPS[i], open = f(s); if (!open.length) throw new Error(`dead end at ${k}`); if (k === 'finale') { count(options, open.length); finales++; if (open.every((v) => { const e = ending({ ...s, finale: v }); return e.civilians === 'lives lost' || e.lastPerson === 'lost'; })) cornered++; } if (k === 'drawing') count(ways, approaches(s).join('+'));
  const found = new Set(); for (const v of open) { s[k] = v; for (const e of walk(i + 1, s)) found.add(e); } delete s[k];
  if (k === 'briefing' || k === 'order' || k === 'drawing') count((reach[k] ??= {}), [...found].sort().join('')); return found;
}
walk(0, {});
if (!['A', 'B', 'C'].every((e) => tally[e])) throw new Error('an ending cannot be reached');
if (Object.keys(options).some((n) => +n < 2)) throw new Error('a finale without a choice');
console.log(JSON.stringify({ total, tally, withADeath: deaths, finales, finalesWhereEveryChoiceCostsALife: cornered, variants: variants.size, finaleOptions: options, waysUp: Object.keys(ways), endingsStillOpenBefore: { mission02: reach.briefing, mission04: reach.order, mission05: reach.drawing } }, null, 1)); if (process.argv.includes('-v')) console.log([...variants].sort().join('\n'));
