import { useState } from 'react';
import { engine } from '../../app/engineRef';
import { useMission } from '../../app/mission';
import { useCombat } from '../../store/combatStore';
import { useGame } from '../../store/gameStore';
import { FieldNotes } from './FieldNotes';
import { Controls, MenuButton } from '../ui/controls';

export function PauseMenu() {
  const def = useMission(), { objectiveIndex, finished, hint, replaying } = useGame(), [tab, setTab] = useState<'mission' | 'notes'>('mission'), fight = useCombat((c) => c.contact), [saved, setSaved] = useState<'idle' | 'ok' | 'failed'>('idle');
  return (
    <section role="dialog" aria-label="Paused" className="fade absolute inset-0 z-10 grid items-start gap-12 overflow-auto md:content-center-safe bg-ink/82 px-[clamp(1.5rem,6vw,6rem)] py-12 backdrop-blur-[3px] md:grid-cols-[22rem_1fr]">
      <div className="enter"><h2 className="font-display text-6xl font-semibold">Paused</h2><p className="mb-6 mt-1 min-h-6 leading-snug text-brass">{replaying && 'Replay. Your campaign is not changed by it.'}</p>
        <MenuButton autoFocus onClick={() => engine().resume()}>Resume</MenuButton><MenuButton onClick={() => engine().overlay('map')}>Map</MenuButton>
        <MenuButton disabled={fight} onClick={async () => setSaved((await engine().save()) ? 'ok' : 'failed')} note={fight ? 'Not during a fight' : saved === 'ok' ? 'Saved' : saved === 'failed' ? 'Storage blocked; kept until you close this tab' : undefined}>Save game</MenuButton>
        <MenuButton onClick={() => engine().overlay('settings')}>Settings</MenuButton><MenuButton back onClick={() => void engine().quitToMenu(replaying ? 'campaign' : 'main')} note={fight ? 'Keeps the last save' : 'Saves first'}>{replaying ? 'Leave the replay' : 'Quit to main menu'}</MenuButton></div>
      <div className="enter max-w-2xl" style={{ animationDelay: '.08s' }}><div role="tablist" className="mb-6 flex gap-7 border-b border-bone/15 font-display text-2xl">{([['mission', 'Mission'], ['notes', 'Field notes']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px border-b-2 pb-2 ${tab === id ? 'border-brass' : 'border-transparent text-ash hover:text-bone'}`}>{label}</button>)}</div>
        {tab === 'notes' ? <div className="scroller max-h-[62vh] overflow-auto pr-4"><FieldNotes /></div> : <><h3 className="font-display text-3xl font-medium">{def.title}</h3>
        <ol className="mt-4 space-y-2">{def.objectives.map((o, i) => { const done = finished || i < objectiveIndex, now = !finished && i === objectiveIndex; return <li key={o.id} className={`border-l-2 pl-4 ${now ? 'border-brass' : done ? 'border-bone/40 text-ash line-through decoration-bone/30' : 'border-bone/10 text-ash/60'}`}>{done || now ? o.title : 'Not yet known'}{now && <p className="text-ash">{hint || o.hint}</p>}</li>; })}</ol>
        <div className="mt-9"><Controls /></div></>}</div>
    </section>
  );
}
