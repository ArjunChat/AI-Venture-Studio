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
  ['shaft', () => [true, false]], // found by exploring
  ['gallery_two', () => [true, false]], // drawing read by exploring
  ['pant', () => ['working', 'held', 'arrested']],
  ['water', () => ['door', 'archive']],
  // Mission 04
  ['order', () => ['obeyed', 'refused', 'in_writing']],
  ['shelter', (s) => (s.order === 'obeyed' ? ['home'] : ['school', 'ridge'])],
  ['truth', () => ['told', 'calmed']],
  ['lepcha', () => ['freed', 'left']],
  // Mission 05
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
export function ending(s) {
  const flood = s.finale === 'leave' || (s.finale === 'release' && s.drawing !== 'shown'), moved = s.shelter === 'ridge' || (s.warning !== 'silent' && s.truth === 'told');
  return { ending: s.finale === 'release' && !flood ? 'A' : s.finale === 'hold' ? 'B' : 'C', people: flood ? (moved ? 'safe' : 'lives lost') : 'safe', valley: flood ? 'drowned' : s.finale === 'release' ? 'fields lost' : 'standing', lastMan: s.finale === 'close' ? (s.shaft ? 'hurt' : 'lost') : 'none', record: record(s) };
}

const count = (o, k) => { o[k] = (o[k] ?? 0) + 1; }, tally = {}, variants = new Set(), reach = {}, ways = {}, options = {}; let total = 0;
function walk(i, s) {
  if (i === STEPS.length) { total++; const e = ending(s); count(tally, e.ending); variants.add([e.ending, s.finale, e.people, e.valley, e.lastMan, e.record].join(' / ')); return new Set([e.ending]); }
  const [k, f] = STEPS[i], open = f(s); if (!open.length) throw new Error(`dead end at ${k}`); if (k === 'finale') count(options, open.length); if (k === 'drawing') count(ways, approaches(s).join('+'));
  const found = new Set(); for (const v of open) { s[k] = v; for (const e of walk(i + 1, s)) found.add(e); } delete s[k];
  if (k === 'briefing' || k === 'order' || k === 'drawing') count((reach[k] ??= {}), [...found].sort().join('')); return found;
}
walk(0, {});
if (!['A', 'B', 'C'].every((e) => tally[e])) throw new Error('an ending cannot be reached');
if (Object.keys(options).some((n) => +n < 2)) throw new Error('a finale without a choice');
console.log(JSON.stringify({ total, tally, variants: variants.size, finaleOptions: options, waysUp: Object.keys(ways), endingsStillOpenBefore: { mission02: reach.briefing, mission04: reach.order, mission05: reach.drawing } }, null, 1)); if (process.argv.includes('-v')) console.log([...variants].sort().join('\n'));
