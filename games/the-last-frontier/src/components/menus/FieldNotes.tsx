import { engine } from '../../app/engineRef';
import { STANDING } from '../../data/story/briefing';

/** What has been found out, what follows from it, and where the player stands with the others. */
export function FieldNotes() {
  const s = engine().session?.sim.story; if (!s) return null; const notes = s.notes(), found = notes.filter((n) => !n.deduced).reverse(), worked = notes.filter((n) => n.deduced).reverse();
  return (
    <div data-testid="notes" className="max-w-2xl">
      <h3 className="font-display text-3xl font-medium">Task force</h3>
      <dl className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-3">{s.standing().map((p) => <div key={p.id} data-testid={`standing-${p.id}`} className="border-l-2 border-bone/25 pl-3"><dt className="font-display text-xl leading-tight">{p.name}</dt><dd className="text-ash">{STANDING[p.band]}</dd></div>)}</dl>
      {worked.length > 0 && <><h3 className="mt-8 font-display text-3xl font-medium">What it adds up to</h3><ul className="mt-3 space-y-3">{worked.map((n) => <li key={n.id} className="border-l-2 border-brass pl-4"><b className="font-display text-xl font-medium">{n.title}</b><p className="leading-snug text-bone/85">{n.text}</p></li>)}</ul></>}
      <h3 className="mt-8 font-display text-3xl font-medium">Found so far</h3>
      {found.length ? <ul className="mt-3 space-y-3">{found.map((n) => <li key={n.id} className="border-l-2 border-bone/25 pl-4"><b className="font-display text-xl font-medium">{n.title}</b><p className="leading-snug text-bone/85">{n.text}</p><p className="text-sm text-ash">{n.source}</p></li>)}</ul> : <p className="mt-2 text-ash">Nothing yet. Look at things, and ask people.</p>}
    </div>
  );
}
