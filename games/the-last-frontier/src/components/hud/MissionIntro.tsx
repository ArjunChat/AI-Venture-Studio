import { engine } from '../../app/engineRef';
import { MISSION_01 } from '../../data/missions/mission01';
import { DifficultyChoice } from '../ui/DifficultyChoice';
import { MenuButton } from '../ui/controls';

export function MissionIntro() {
  return <section role="dialog" aria-label="Mission briefing" className="fade absolute inset-0 grid items-center overflow-auto bg-ink/86 px-[clamp(1.5rem,9vw,10rem)] py-12"><div className="max-w-2xl"><h2 className="enter font-display text-[clamp(3rem,6vw,5.4rem)] font-semibold leading-[.9]">{MISSION_01.title}</h2><div className="mt-8 space-y-4 text-xl leading-relaxed">{MISSION_01.opening.map((l, i) => <p key={l} className={`enter ${i === 0 ? 'text-brass' : ''}`} style={{ animationDelay: `${0.4 + i * 0.7}s` }}>{l}</p>)}</div><div className="enter mt-8 max-w-xl" style={{ animationDelay: '.6s' }}><DifficultyChoice /></div><div className="enter mt-6 max-w-xs" style={{ animationDelay: '.6s' }}><MenuButton autoFocus onClick={() => engine().resume()}>Begin mission</MenuButton></div></div></section>;
}
