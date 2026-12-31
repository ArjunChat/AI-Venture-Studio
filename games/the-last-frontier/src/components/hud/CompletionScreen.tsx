import { engine } from '../../app/engineRef';
import { useMission } from '../../app/mission';
import { factsOf, nextMission } from '../../game/campaign/progress';
import { recordOf } from '../../game/campaign/record';
import { displayName, getCharacter } from '../../game/characters/CharacterData';
import { useGame } from '../../store/gameStore';
import { ReplayComparison } from '../menus/ReplayComparison';
import { duration, MenuButton } from '../ui/controls';

export function CompletionScreen() {
  const def = useMission(), g = useGame(), sim = engine().session?.sim, outcomes = sim?.encounter.summary() ?? [], carried = sim?.story.carried() ?? [], own = g.replaying ? null : g.save, next = own && nextMission(def.id, own.world), proof = own ? recordOf(own).evidence : [], coda = !!sim?.pkg.coda, title = g.replaying ? 'Replay complete' : coda ? 'What became of it' : 'Mission complete', begun = (g.replaying ? g.replay : g.save)?.campaign.completed.filter((m) => m.id !== def.id).at(-1)?.at ?? 0;
  return <section role="dialog" aria-label={title} className="graticule fade absolute inset-0 z-10 grid items-center overflow-auto bg-ink/90 px-[clamp(1.5rem,9vw,10rem)] py-12"><div className="max-w-3xl">
    <h2 className="enter font-display text-[clamp(3rem,7vw,6rem)] font-semibold leading-[.88]">{title}</h2><p className="mt-3 text-xl text-brass">{def.title}, {displayName(getCharacter(g.characterId))}</p>
    {g.replaying && <p className="mt-2 text-lg text-ash">This is kept apart. Your campaign still holds what you decided the first time.</p>}
    <div className="mt-7 space-y-3 text-xl leading-relaxed">{!g.replaying && [...def.debrief, ...(sim?.pkg.epilogue?.(factsOf(sim.story.serialize())) ?? [])].map((l) => <p key={l}>{l}</p>)}{outcomes.map((o) => <p key={o.id} data-testid="outcome"><b className="font-semibold">{o.title}.</b> {o.text}</p>)}{!g.replaying && <p className="text-ash">{def.nextHook}</p>}</div>
    {g.replaying && g.save && g.replay && <div className="mt-6"><ReplayComparison campaign={g.save} replay={g.replay} /></div>}
    {!g.replaying && carried.length > 0 && <div data-testid="carried" className="mt-6"><h3 className="font-display text-2xl font-medium">What you carry with you</h3><ul className="mt-2 space-y-1 text-lg text-bone/85">{carried.slice(0, 6).map((l) => <li key={l} className="border-l-2 border-brass pl-3">{l}</li>)}</ul></div>}
    {proof.length > 0 && <div data-testid="proof" className="mt-6"><h3 className="font-display text-2xl font-medium">What you can prove</h3><ul className="mt-2 space-y-1 text-lg text-bone/85">{proof.map((e) => <li key={e.id} className="border-l-2 border-bone/30 pl-3">{e.title} <span className="text-ash">{e.state}</span></li>)}</ul></div>}
    <dl className="mt-7 flex flex-wrap gap-x-12 gap-y-3">{[['Objectives', `${def.objectives.length} of ${def.objectives.length}`], ...(coda ? [] : [['Locations found', `${g.discovered.length} of ${sim?.level.sites.length ?? g.discovered.length}`]]), ['Time in the valley', duration(Math.max(0, g.playSeconds - begun))]].map(([k, v]) => <div key={k}><dt className="text-ash">{k}</dt><dd className="font-display text-3xl tabular-nums">{v}</dd></div>)}</dl>
    <div className="mt-7 max-w-md">{next && <MenuButton autoFocus onClick={() => void engine().advance()} note={next.coda ? next.def.code[0] + next.def.code.slice(1).toLowerCase() : next.def.title}>{next.coda ? 'Eleven days later' : 'Go on to the next mission'}</MenuButton>}<MenuButton autoFocus={!next} onClick={() => engine().resume()}>Keep exploring</MenuButton>
      <MenuButton onClick={() => void engine().quitToMenu('campaign')}>{g.replaying ? 'Back to the campaign' : 'See the campaign'}</MenuButton>{!g.replaying && <MenuButton back onClick={() => void engine().quitToMenu()}>Return to main menu</MenuButton>}</div></div></section>;
}
