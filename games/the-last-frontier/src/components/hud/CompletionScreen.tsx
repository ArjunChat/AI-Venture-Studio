import { engine } from '../../app/engineRef';
import { useMission } from '../../app/mission';
import { displayName, getCharacter } from '../../game/characters/CharacterData';
import { useGame } from '../../store/gameStore';
import { duration, MenuButton } from '../ui/controls';

export function CompletionScreen() {
  const def = useMission(), g = useGame(), sim = engine().session?.sim, outcomes = sim?.encounter.summary() ?? [], carried = sim?.story.carried() ?? [];
  return <section role="dialog" aria-label="Mission complete" className="graticule fade absolute inset-0 z-10 grid items-center overflow-auto bg-ink/90 px-[clamp(1.5rem,9vw,10rem)] py-12"><div className="max-w-3xl">
    <h2 className="enter font-display text-[clamp(3rem,7vw,6rem)] font-semibold leading-[.88]">Mission complete</h2><p className="mt-3 text-xl text-brass">{def.title}, {displayName(getCharacter(g.characterId))}</p>
    <div className="mt-7 space-y-3 text-xl leading-relaxed">{def.debrief.map((l) => <p key={l}>{l}</p>)}{outcomes.map((o) => <p key={o.id} data-testid="outcome"><b className="font-semibold">{o.title}.</b> {o.text}</p>)}<p className="text-ash">{def.nextHook}</p></div>
    {carried.length > 0 && <div data-testid="carried" className="mt-6"><h3 className="font-display text-2xl font-medium">What you carry with you</h3><ul className="mt-2 space-y-1 text-lg text-bone/85">{carried.slice(0, 6).map((l) => <li key={l} className="border-l-2 border-brass pl-3">{l}</li>)}</ul></div>}
    <dl className="mt-7 flex flex-wrap gap-x-12 gap-y-3">{[['Objectives', `${def.objectives.length} of ${def.objectives.length}`], ['Locations found', `${g.discovered.length} of ${sim?.level.sites.length ?? g.discovered.length}`], ['Time in the valley', duration(g.playSeconds)]].map(([k, v]) => <div key={k}><dt className="text-ash">{k}</dt><dd className="font-display text-3xl tabular-nums">{v}</dd></div>)}</dl>
    <div className="mt-7 max-w-sm"><MenuButton autoFocus onClick={() => engine().resume()}>Keep exploring</MenuButton><MenuButton back onClick={() => void engine().quitToMenu()}>Return to main menu</MenuButton></div></div></section>;
}
