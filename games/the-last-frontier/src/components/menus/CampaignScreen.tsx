import { useEffect, useState } from 'react';
import { engine } from '../../app/engineRef';
import { CAMPAIGN, CAMPAIGN_LENGTH } from '../../data/campaign/missions';
import { CODA } from '../../data/missions/coda';
import { factsOf, nextMission } from '../../game/campaign/progress';
import { recordOf, type CampaignRecord } from '../../game/campaign/record';
import { displayName, getCharacter } from '../../game/characters/CharacterData';
import { finishedSave } from '../../game/core/Simulation';
import type { MissionPackage } from '../../game/missions/MissionPackage';
import { saveManager, type SaveGame } from '../../game/save/SaveManager';
import { useGame } from '../../store/gameStore';
import { duration, MenuButton } from '../ui/controls';
import { ReplayComparison } from './ReplayComparison';


/** Where the campaign stands, what it holds, and the way back into finished missions. The campaign and a replay never share a heading. */
export function CampaignScreen() {
  const { save: stored, replay } = useGame(), [read, setRead] = useState<{ from: SaveGame; save: SaveGame } | null>(null), [results, setResults] = useState<Record<string, SaveGame>>({}), save = read && read.from === stored ? read.save : stored;
  const coda = CODA.find((m) => save?.mission.missionId === m.def.id || save?.campaign.completed.some((c) => c.id === m.def.id)), chapters = coda ? [...CAMPAIGN, coda] : CAMPAIGN;
  const [picked, setPicked] = useState(() => Math.max(0, chapters.findIndex((m) => m.def.id === stored?.mission.missionId))), [tab, setTab] = useState<'mission' | 'record'>('mission'), pkg = chapters[picked] ?? CAMPAIGN[0];
  useEffect(() => { let on = true; void saveManager.loadReplays().then((r) => on && setResults(r)); return () => { on = false; }; }, []);
  // Saves from before the story was recorded say what they know once they have been read through.
  useEffect(() => { let on = true; if (stored && !stored.world) void finishedSave(stored).then((s) => on && setRead({ from: stored, save: s })); return () => { on = false; }; }, [stored]);
  const done = (id: string) => save?.campaign.completed.find((c) => c.id === id), now = (id: string) => save?.mission.missionId === id && !save.mission.finished;
  const word = (m: MissionPackage) => (done(m.def.id) ? 'Finished' : now(m.def.id) ? 'In progress' : save ? 'Not reached yet' : 'Not started');
  return (
    <section aria-label="Campaign" className="graticule fade absolute inset-0 overflow-auto bg-ink/92 px-[clamp(1.5rem,6vw,6rem)] py-[clamp(1.5rem,6vh,4rem)]">
      <div className="grid gap-x-16 gap-y-10 md:grid-cols-[21rem_minmax(0,46rem)]">
        <div className="enter">
          <h1 className="font-display text-6xl font-semibold leading-none">Campaign</h1>
          <p className="mt-3 text-ash">{save ? `${displayName(getCharacter(save.characterId))}, ${duration(save.playSeconds)} played` : 'No campaign has been started.'}</p>
          <ol className="my-7" aria-label="Missions">{Array.from({ length: Math.max(CAMPAIGN_LENGTH, chapters.length) }, (_, i) => { const m = chapters[i], on = i === picked && !!m; return <li key={i}><button disabled={!m} aria-pressed={on} onClick={() => { setPicked(i); setTab('mission'); }} className={`flex w-full items-baseline gap-4 border-l-2 py-2 pl-4 text-left disabled:cursor-default ${on ? 'border-brass' : 'border-bone/12'} ${m ? 'hover:border-bone/60' : ''}`}>
            <span className={`font-display text-2xl font-medium tabular-nums ${m ? 'text-bone' : 'text-bone/40'}`}>{m?.coda ? <span aria-hidden>&middot;</span> : i + 1}</span><span><span className={`block font-display text-xl font-medium leading-tight ${m ? '' : 'text-bone/40'}`}>{m ? m.def.title : `Mission ${String(i + 1).padStart(2, '0')}`}</span><span className={`text-sm ${m && now(m.def.id) ? 'text-brass' : m ? 'text-ash' : 'text-ash/70'}`}>{m ? word(m) : 'Not in this version yet'}</span></span></button></li>; })}</ol>
          <MenuButton back onClick={() => useGame.setState({ screen: 'main' })}>Return to menu</MenuButton>
        </div>
        <div className="enter" style={{ animationDelay: '.08s' }}>
          <div role="tablist" className="mb-7 flex gap-7 border-b border-bone/15 font-display text-2xl">{([['mission', 'Mission'], ['record', 'Record']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} disabled={id === 'record' && !save} onClick={() => setTab(id)} className={`-mb-px border-b-2 pb-2 disabled:opacity-35 ${tab === id ? 'border-brass' : 'border-transparent text-ash hover:text-bone'}`}>{label}</button>)}</div>
          {tab === 'record' && save ? <Record r={recordOf(save)} /> : <Mission key={pkg.def.id} pkg={pkg} save={save} at={done(pkg.def.id)?.at} replay={replay?.mission.missionId === pkg.def.id ? replay : null} other={!!replay && replay.mission.missionId !== pkg.def.id} result={results[pkg.def.id]} />}
        </div>
      </div>
    </section>
  );
}

function Mission({ pkg, save, at, replay, other, result }: { pkg: MissionPackage; save: SaveGame | null; at?: number; replay: SaveGame | null; /** A replay of another mission is waiting. */ other: boolean; result?: SaveGame }) {
  const { def } = pkg, [sure, setSure] = useState(false), here = save?.mission.missionId === def.id, finished = at !== undefined, following = here && save.mission.finished ? nextMission(def.id, save.world) : null, made = save && finished ? recordOf(save).decisions.filter((d) => d.mission === def.id) : [];
  const again = () => void engine().replay(def.id);
  return <div>
    <h2 className="font-display text-4xl font-semibold leading-none">{def.title}</h2>
    {!save ? <p className="mt-4 max-w-2xl text-lg leading-relaxed">{def.opening[0]}</p> : finished ? <div className="mt-4 max-w-2xl space-y-3 text-lg leading-relaxed">{[...def.debrief, ...(pkg.epilogue?.(factsOf(save.world)) ?? [])].map((l) => <p key={l}>{l}</p>)}</div> : here ? <div className="mt-4 border-l-2 border-brass pl-4"><p className="font-display text-2xl font-medium">{def.objectives[save.mission.index].title}</p><p className="text-ash">{def.objectives[save.mission.index].hint}</p></div> : <p className="mt-4 text-ash">You have not reached this mission.</p>}
    {made.length > 0 && <dl data-testid="made" className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">{made.map((d) => <div key={d.id} className="border-l-2 border-bone/25 pl-3"><dt className="text-sm text-ash">{d.title}</dt><dd className="leading-snug">{d.text}</dd></div>)}</dl>}
    <div className="mt-6 max-w-md">
      {!save && <MenuButton autoFocus onClick={() => useGame.setState({ screen: 'characters', startAfterSelect: true })}>Begin the campaign</MenuButton>}
      {save && here && <MenuButton autoFocus={!following} onClick={() => void engine().start(save.characterId, save)} note={finished ? 'Explore freely' : undefined}>Continue campaign</MenuButton>}
      {following && <MenuButton autoFocus onClick={() => void engine().advance()} note={following.coda ? 'Epilogue' : following.def.title}>{following.coda ? 'Eleven days later' : 'Go on to the next mission'}</MenuButton>}
    </div>
    {finished && <section aria-label="Replay" data-testid="replay" className="mt-9 border border-dashed border-bone/25 p-5">
      <h3 className="font-display text-2xl font-medium text-brass">Replay</h3><p className="mt-1 max-w-xl leading-snug text-ash">Play this mission again from its beginning and decide differently. A replay has its own save. Your campaign keeps what you decided the first time.</p>
      <div className="mt-3 max-w-md">{sure ? <><p className="mb-2">{other ? 'A replay of another mission is not finished. It would be lost.' : 'You have a replay that is not finished. It would be lost.'}</p><MenuButton autoFocus onClick={again}>Start a new replay</MenuButton><MenuButton back onClick={() => setSure(false)}>Keep the old one</MenuButton></> : <>
        {replay && <MenuButton onClick={() => void engine().resumeReplay()} note={replay.mission.finished ? undefined : def.objectives[replay.mission.index].title}>Continue replay</MenuButton>}
        <MenuButton onClick={() => (replay || other ? setSure(true) : again())}>Replay this mission</MenuButton>
        {replay && <MenuButton back onClick={() => void engine().dropReplay()}>Discard replay</MenuButton>}</>}</div>
      {result && save && <div data-testid="last-replay" className="mt-5"><h4 className="mb-2 font-display text-xl font-medium">Your last finished replay, not part of the campaign</h4><ReplayComparison campaign={save} replay={result} /></div>}
    </section>}
  </div>;
}

function Record({ r }: { r: CampaignRecord }) {
  const head = 'font-display text-3xl font-medium', none = 'mt-2 text-ash';
  return <div data-testid="record" className="space-y-9">
    <section><h2 className={head}>What you decided</h2>{r.decisions.length ? <ol className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">{r.decisions.map((d) => <li key={d.id} className="border-l-2 border-bone/25 pl-3"><span className="block text-sm text-ash">{d.title}</span><span className="leading-snug">{d.text}</span></li>)}</ol> : <p className={none}>Nothing yet.</p>}</section>
    <section><h2 className={head}>What you can prove</h2>{r.evidence.length ? <ul className="mt-3 space-y-3">{r.evidence.map((e) => <li key={e.id} data-testid={`evidence-${e.id}`} className="border-l-2 border-brass pl-4"><b className="font-display text-xl font-medium">{e.title}</b><span className="ml-3 text-brass">{e.state}</span><p className="leading-snug text-bone/85">{e.text}</p></li>)}</ul> : <p className={none}>Nothing yet. Knowing a thing is not the same as being able to show it.</p>}</section>
    <section><h2 className={head}>The others</h2><dl className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-3">{r.people.map((p) => <div key={p.id} className="border-l-2 border-bone/25 pl-3"><dt className="font-display text-xl leading-tight">{p.name}</dt><dd className="text-ash">{p.words}</dd></div>)}</dl></section>
    <section><h2 className={head}>What you know</h2>{r.findings.length ? <ul className="mt-3 space-y-3">{r.findings.map((f) => <li key={f.id} className={`border-l-2 pl-4 ${f.deduced ? 'border-brass' : 'border-bone/25'}`}><b className="font-display text-xl font-medium">{f.title}</b><p className="leading-snug text-bone/85">{f.text}</p><p className="text-sm text-ash">{f.source}</p></li>)}</ul> : <p className={none}>Nothing yet.</p>}</section>
  </div>;
}
