import { compareReplay } from '../../game/campaign/record';
import type { SaveGame } from '../../game/save/SaveManager';

/** The campaign on the left, the replay on the right, each under its own name. */
export function ReplayComparison({ campaign, replay }: { campaign: SaveGame; replay: SaveGame }) {
  const { decisions, found } = compareReplay(campaign, replay), cell = 'border-t border-bone/12 py-2 pr-6 align-top';
  return <div data-testid="comparison">
    {decisions.length > 0 && <table className="w-full text-left leading-snug"><thead className="font-display text-lg text-ash"><tr><th className="w-1/4 pb-1 pr-6 font-medium"><span className="sr-only">Decision</span></th><th className="pb-1 pr-6 font-medium text-bone">In your campaign</th><th className="pb-1 font-medium text-brass">In the replay</th></tr></thead>
      <tbody>{decisions.map((d) => <tr key={d.id} data-testid={`compare-${d.id}`}><th scope="row" className={`${cell} font-normal text-ash`}>{d.about}</th><td className={cell}>{d.campaign}</td><td className={`${cell} ${d.same ? 'text-ash' : 'text-brass'}`}>{d.same ? 'The same' : d.replay}</td></tr>)}</tbody></table>}
    {found.length > 0 && <p className="mt-3 leading-snug"><span className="text-ash">Only found in the replay: </span>{found.join(', ')}</p>}
  </div>;
}
