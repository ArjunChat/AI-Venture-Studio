import { useState } from 'react';
import { engine } from '../../app/engineRef';
import { SQUAD } from '../../data/combat/squad';
import { WEAPONS } from '../../data/combat/weapons';
import { CHARACTERS } from '../../data/characters/characters';
import { ASSET_BASE } from '../../game/core/assets';
import { audio } from '../../game/audio/AudioManager';
import { displayName, getCharacter, type AttributeKey, type CharacterData } from '../../game/characters/CharacterData';
import { optionsFor, SLOTS } from '../../game/characters/Customization';
import type { Expression } from '../../game/characters/FaceController';
import { useGame } from '../../store/gameStore';
import { useWardrobe } from '../../store/wardrobeStore';
import { MenuButton } from '../ui/controls';
import { CharacterPreview, type PreviewMotion, type PreviewState, type PreviewView } from './CharacterPreview';

const ATTR: [AttributeKey, string][] = [['leadership', 'Leadership'], ['fieldcraft', 'Fieldcraft'], ['intelligence', 'Intelligence'], ['endurance', 'Endurance']];
const MOTIONS: [PreviewMotion, string][] = [['stand', 'Stand'], ['walk', 'Walk'], ['run', 'Run'], ['crouch', 'Crouch']];
const VIEWS: [PreviewView, string][] = [['full', 'Full'], ['kit', 'Kit'], ['face', 'Face'], ['hands', 'First person']];
const ITEMS: [PreviewState['item'], string][] = [['none', 'Hands'], ['rifle', 'Rifle'], ['marksman', 'Marksman rifle'], ['sidearm', 'Sidearm']];
const MOODS: [Expression, string][] = [['neutral', 'Neutral'], ['focused', 'Focused'], ['concerned', 'Concerned'], ['angry', 'Angry'], ['sad', 'Sad'], ['confident', 'Confident'], ['surprised', 'Surprised'], ['determined', 'Determined']];

function Row<T extends string>({ label, value, items, onPick, hideLabel }: { label: string; value: T; items: [T, string][]; onPick(v: T): void; hideLabel?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className={hideLabel ? 'flex flex-wrap' : 'grid grid-cols-[6.5rem_1fr] items-baseline gap-3'}>
      {!hideLabel && <span className="text-ash">{label}</span>}
      <div className="flex flex-wrap">{items.map(([v, l]) => <button key={v} role="radio" aria-checked={v === value} onClick={() => { audio.ui('click'); onPick(v); }} className={`border-b-2 px-3 py-1 font-display text-[1.05rem] ${v === value ? 'border-brass text-bone' : 'border-bone/12 text-ash hover:border-bone/50 hover:text-bone'}`}>{l}</button>)}</div>
    </div>
  );
}

function Profile({ c }: { c: CharacterData }) {
  return <>
    <p className="mt-5 leading-relaxed">{c.biography}</p>
    <p className="mt-3 leading-relaxed text-ash">{c.campaign}</p>
    <dl className="mt-6 space-y-2">{ATTR.map(([k, l]) => <div key={k} className="grid grid-cols-[7rem_1fr_1.5rem] items-center gap-3"><dt className="text-ash">{l}</dt><dd className="flex gap-[3px]">{Array.from({ length: 10 }, (_, i) => <i key={i} className={`h-2 flex-1 ${i < c.attributes[k] ? 'bg-bone/80' : 'bg-bone/12'}`} />)}</dd><dd className="text-right font-display text-lg tabular-nums">{c.attributes[k]}</dd></div>)}</dl>
    <p className="mt-3 text-sm text-ash">{c.personality.join(', ')}. Attributes describe the character; they start to affect play in a later stage.</p>
  </>;
}

/** What this person brings to the task force, and what every one of them may draw. */
function Equipment({ c, onShow }: { c: CharacterData; onShow(item: PreviewState['item']): void }) {
  const role = SQUAD[c.id];
  return (
    <div className="mt-5 space-y-6" data-testid="equipment">
      <section><h3 className="mb-1.5 border-b border-bone/15 pb-1 font-display text-xl font-medium">In the squad</h3><p className="leading-relaxed">{role.summary}</p><p className="mt-1 text-ash">Carries the {WEAPONS[role.weapon].name} when somebody else leads.</p></section>
      <section><h3 className="mb-1.5 border-b border-bone/15 pb-1 font-display text-xl font-medium">Weapons</h3>
        <ul className="divide-y divide-bone/10">{Object.values(WEAPONS).map((w) => <li key={w.id} className="grid grid-cols-[1fr_auto] items-center gap-4 py-3"><div><p className="font-display text-xl leading-tight">{w.name}</p><p className="text-sm text-ash">{w.category}. {w.note}</p></div><button onClick={() => { audio.ui('click'); onShow(w.id); }} aria-label={`Look at ${w.name}`} className="border border-bone/25 px-3 py-1 font-display hover:border-bone">Look at it</button></li>)}</ul>
        <p className="mt-2 text-sm text-ash">You start with the rifle and the sidearm. The marksman rifle can be drawn at the weapon rack in the outpost.</p></section>
    </div>
  );
}

function Outfit({ c }: { c: CharacterData }) {
  const outfit = useWardrobe((s) => s.outfits[c.id]), { choose, reset } = useWardrobe.getState();
  return (
    <div className="mt-5 space-y-5" data-testid="outfit">
      {(['Uniform', 'Kit', 'Appearance'] as const).map((g) => {
        const slots = SLOTS.filter((s) => s.group === g && optionsFor(c.id, s.slot).length > 1); if (!slots.length) return null;
        return <section key={g}><h3 className="mb-1.5 border-b border-bone/15 pb-1 font-display text-xl font-medium">{g}</h3><div className="space-y-1">{slots.map((s) => <Row key={s.slot} label={s.label} value={outfit[s.slot]} items={optionsFor(c.id, s.slot).map((o) => [o.id, o.label])} onPick={(v) => choose(c.id, s.slot, v)} />)}</div></section>;
      })}
      <button className="text-ash underline decoration-bone/30 underline-offset-4 hover:text-bone" onClick={() => { audio.ui('back'); reset(c.id); }}>Restore issued kit</button>
    </div>
  );
}

export function CharacterSelect() {
  const { characterId, startAfterSelect } = useGame(), [id, setId] = useState(characterId), c = getCharacter(id), outfit = useWardrobe((s) => s.outfits[id]);
  const [tab, setTab] = useState<'profile' | 'outfit' | 'equipment'>('profile'), [view, setView] = useState<PreviewState>({ motion: 'stand', view: 'full', expression: 'neutral', item: 'rifle' });
  const back = () => useGame.setState({ screen: 'main' });
  const confirm = () => { useGame.setState({ characterId: id }); if (startAfterSelect) void engine().start(id); else back(); };
  return (
    <section className="studio fade scroller absolute inset-0 grid grid-rows-[auto_1fr] overflow-auto lg:grid-cols-[16rem_minmax(20rem,1fr)_minmax(25rem,30rem)] lg:grid-rows-1">
      <div className="flex flex-col p-8 lg:justify-center"><h2 className="mb-6 font-display text-3xl font-medium text-ash">Choose who you are</h2>
        <div role="radiogroup" aria-label="Characters" className="flex flex-wrap gap-x-6 lg:block">{CHARACTERS.map((x) => <button key={x.id} role="radio" aria-checked={x.id === id} onClick={() => { audio.ui('click'); setId(x.id); }} onMouseEnter={() => audio.ui('hover')} className={`flex items-center gap-3.5 border-l-2 py-2 pl-4 text-left lg:w-full ${x.id === id ? 'border-brass text-bone' : 'border-bone/12 text-ash hover:border-bone/50 hover:text-bone'}`}><img src={`${ASSET_BASE}portraits/${x.id}.webp`} alt="" width={56} height={56} className={x.id === id ? '' : 'opacity-60'} /><span><span className="block text-sm">{x.rank}</span><span className="font-display text-[1.45rem] font-medium leading-none">{x.name}</span></span></button>)}</div></div>
      <div className="flex h-[64vh] min-h-96 flex-col lg:sticky lg:top-0 lg:h-screen">
        <div className="min-h-0 flex-1"><CharacterPreview character={c} outfit={outfit} state={view} /></div>
        <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-1 px-4 pb-5">
          <Row hideLabel label="View" value={view.view} items={VIEWS} onPick={(v) => setView({ ...view, view: v })} />
          {view.view === 'face' ? <Row hideLabel label="Expression" value={view.expression} items={MOODS} onPick={(v) => setView({ ...view, expression: v })} /> : view.view === 'hands' ? <Row hideLabel label="In hand" value={view.item} items={ITEMS} onPick={(v) => setView({ ...view, item: v })} /> : <Row hideLabel label="Movement" value={view.motion} items={MOTIONS} onPick={(v) => setView({ ...view, motion: v })} />}
        </div>
      </div>
      <article key={id} className="enter flex flex-col lg:h-screen">
        <div className="scroller min-h-0 flex-1 overflow-auto p-8 pb-2 lg:pr-12">
        <h1 className="font-display text-[3.2rem] font-semibold leading-[.92]">{c.name}</h1>
        <p className="mt-2 text-lg text-brass">{c.rank}, {c.role}, age {c.age}</p>
        <div role="tablist" aria-label="Details" className="mt-4 flex gap-6">{([['profile', 'Profile'], ['outfit', 'Uniform and kit'], ['equipment', 'Equipment']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { audio.ui('click'); setTab(k); }} className={`border-b-2 pb-1 font-display text-xl ${tab === k ? 'border-brass text-bone' : 'border-transparent text-ash hover:text-bone'}`}>{l}</button>)}</div>
        {tab === 'profile' ? <Profile c={c} /> : tab === 'outfit' ? <Outfit c={c} /> : <Equipment c={c} onShow={(item) => setView({ ...view, view: 'hands', item })} />}
        </div>
        <div className="border-t border-bone/10 px-8 py-5"><MenuButton autoFocus onClick={confirm}>{startAfterSelect ? `Deploy as ${displayName(c)}` : `Select ${displayName(c)}`}</MenuButton><MenuButton back onClick={back}>Return to menu</MenuButton></div>
      </article>
    </section>
  );
}
