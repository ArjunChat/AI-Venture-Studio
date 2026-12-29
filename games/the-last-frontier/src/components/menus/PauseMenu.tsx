import { useState } from 'react';
import { engine } from '../../app/engineRef';
import { MISSION_01 } from '../../data/missions/mission01';
import { useCombat } from '../../store/combatStore';
import { useGame } from '../../store/gameStore';
import { Controls, MenuButton } from '../ui/controls';

export function PauseMenu() {
  const { objectiveIndex, finished } = useGame(), fight = useCombat((c) => c.contact), [saved, setSaved] = useState<'idle' | 'ok' | 'failed'>('idle');
  return (
    <section role="dialog" aria-label="Paused" className="fade absolute inset-0 z-10 grid items-center gap-12 overflow-auto bg-ink/82 px-[clamp(1.5rem,6vw,6rem)] py-12 backdrop-blur-[3px] md:grid-cols-[22rem_1fr]">
      <div className="enter"><h2 className="mb-6 font-display text-6xl font-semibold">Paused</h2>
        <MenuButton autoFocus onClick={() => engine().resume()}>Resume</MenuButton><MenuButton onClick={() => engine().overlay('map')}>Map</MenuButton>
        <MenuButton disabled={fight} onClick={async () => setSaved((await engine().save()) ? 'ok' : 'failed')} note={fight ? 'Not during a fight' : saved === 'ok' ? 'Saved' : saved === 'failed' ? 'Storage blocked; kept until you close this tab' : undefined}>Save game</MenuButton>
        <MenuButton onClick={() => engine().overlay('settings')}>Settings</MenuButton><MenuButton back onClick={() => void engine().quitToMenu()} note={fight ? 'Keeps the last save' : 'Saves first'}>Quit to main menu</MenuButton></div>
      <div className="enter max-w-2xl" style={{ animationDelay: '.08s' }}><h3 className="font-display text-3xl font-medium">{MISSION_01.title}</h3>
        <ol className="mt-4 space-y-2">{MISSION_01.objectives.map((o, i) => { const done = finished || i < objectiveIndex, now = !finished && i === objectiveIndex; return <li key={o.id} className={`border-l-2 pl-4 ${now ? 'border-brass' : done ? 'border-bone/40 text-ash line-through decoration-bone/30' : 'border-bone/10 text-ash/60'}`}>{done || now ? o.title : 'Not yet known'}{now && <p className="text-ash">{o.hint}</p>}</li>; })}</ol>
        <div className="mt-9"><Controls /></div></div>
    </section>
  );
}
