import { engine } from '../../app/engineRef';
import { useMission } from '../../app/mission';
import { useGame } from '../../store/gameStore';
import { DifficultyChoice } from '../ui/DifficultyChoice';
import { MenuButton } from '../ui/controls';

export function MissionIntro() {
  const def = useMission(), replaying = useGame((g) => g.replaying); return <section role="dialog" aria-label="Mission briefing" className="fade absolute inset-0 grid items-center overflow-auto bg-ink/86 px-[clamp(1.5rem,9vw,10rem)] py-12"><div className="max-w-2xl"><h2 className="enter font-display text-[clamp(3rem,6vw,5.4rem)] font-semibold leading-[.9]">{def.title}</h2>{replaying && <p className="mt-3 max-w-xl text-lg text-brass">Replay. What you decide here is kept apart and does not change your campaign.</p>}<div className="mt-8 space-y-4 text-xl leading-relaxed">{def.opening.map((l, i) => <p key={l} className={`enter ${i === 0 ? 'text-brass' : ''}`} style={{ animationDelay: `${0.4 + i * 0.7}s` }}>{l}</p>)}</div><div className="enter mt-8 max-w-xl" style={{ animationDelay: '.6s' }}><DifficultyChoice /></div><div className="enter mt-6 max-w-xs" style={{ animationDelay: '.6s' }}><MenuButton autoFocus onClick={() => engine().resume()}>{replaying ? 'Begin replay' : 'Begin mission'}</MenuButton></div></div></section>;
}
