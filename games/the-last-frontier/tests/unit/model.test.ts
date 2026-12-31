import { describe, expect, it } from 'vitest';
// @ts-expect-error the approved model is a plain script with no types
import * as plan from '../../docs/campaign/branching-model.mjs';
import { doorState, elderOpen, finales, galleryOpen, knowsGallery, lineOpen, outcomeOf, pantThere, stairOpen, stance, wayOut } from '../../src/data/campaign/rules';

type Row = Record<string, string | boolean>;
const model = plan as unknown as { STEPS: [string, (s: Row) => (string | boolean)[]][]; ending(s: Row): { ending: string; civilians: string; lastPerson: string; known: string; valley: string }; stance(s: Row): string; pantThere(s: Row): boolean; knows(s: Row): boolean; wayOut(s: Row): string; approaches(s: Row): string[] };
const PEOPLE = { safe: 'safe', moved: 'moved in time', late: 'moved late, injured', lost: 'lives lost' }, DOOR = { walked: 'walks out', hurt: 'injured', lost: 'lost' };

describe('the rules of the game and the approved design', () => {
  it('say the same about every combination of decisions', () => {
    const s: Row = {}, facts = {
      has: (i: string) => (i === 'shaft' ? s.shaft === true : i === 'shaft_late' ? s.shaft_late === true : i === 'gallery_two' ? s.gallery_two === true : false), did: () => false,
      decided: (d: string) => (d === 'guard' ? (s.guard === 'stays' ? 'rohan' : 'nobody') : d === 'elder' ? (s.elder === 'open' ? 'promised' : 'pressed') : s[d] === 'none' ? undefined : (s[d] as string | undefined)),
    } as unknown as Parameters<typeof outcomeOf>[0];
    let total = 0, wrong = ''; const seen = new Set<string>(), bad = (what: string) => { wrong ||= `${what}: ${JSON.stringify(s)}`; };
    const walk = (i: number): void => {
      if (wrong) return;
      if (i === model.STEPS.length) {
        total++; const o = outcomeOf(facts)!, e = model.ending(s); if (o.ending !== e.ending || PEOPLE[o.people] !== e.civilians || (o.door ? DOOR[o.door] : 'nobody asked') !== e.lastPerson || o.known !== e.known || o.flood !== (e.valley === 'drowned')) bad(`${JSON.stringify(o)} is not ${JSON.stringify(e)}`); seen.add(`${o.ending} ${o.flood} ${o.people} ${o.door} ${o.known}`); return;
      }
      const [k, f] = model.STEPS[i], open = f(s);
      if (k === 'finale') { if ([...finales(facts)].sort().join() !== [...open].sort().join()) bad(`choices ${finales(facts)}`); if (stance(facts) !== model.stance(s) || pantThere(facts) !== model.pantThere(s) || wayOut(facts) !== model.wayOut(s) || (doorState(facts) === 'shut') !== open.includes('hold')) bad('the last hour'); }
      if (k === 'drawing' && (knowsGallery(facts) !== model.knows(s) || elderOpen(facts) !== (s.elder === 'open') || ['road', ...(galleryOpen(facts) ? ['gauge gallery'] : []), ...(stairOpen(facts) ? ['stair'] : [])].sort().join() !== model.approaches(s).sort().join())) bad('the ways up');
      if (k === 'warning' && lineOpen(facts) !== open.includes('line')) bad('the old line');
      for (const v of open) { s[k] = v; walk(i + 1); } delete s[k];
    };
    walk(0); expect(wrong).toBe(''); expect(total).toBe(3087360); expect(seen.size).toBeGreaterThan(20);
  }, 90000);
});
