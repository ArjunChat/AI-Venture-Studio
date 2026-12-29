import { useState } from 'react';
import { engine } from '../../app/engineRef';
import { CHARACTERS } from '../../data/characters/characters';
import { audio } from '../../game/audio/AudioManager';
import { displayName, getCharacter, type AttributeKey } from '../../game/characters/CharacterData';
import { useGame } from '../../store/gameStore';
import { MenuButton } from '../ui/controls';
import { CharacterPreview } from './CharacterPreview';

const ATTR: [AttributeKey, string][] = [['leadership', 'Leadership'], ['fieldcraft', 'Fieldcraft'], ['intelligence', 'Intelligence'], ['endurance', 'Endurance']];
export function CharacterSelect() {
  const { characterId, startAfterSelect } = useGame(), [id, setId] = useState(characterId), c = getCharacter(id);
  const back = () => useGame.setState({ screen: 'main' });
  const confirm = () => { useGame.setState({ characterId: id }); if (startAfterSelect) void engine().start(id); else back(); };
  return (
    <section className="studio fade absolute inset-0 grid grid-rows-[auto_1fr] overflow-auto lg:grid-cols-[17rem_minmax(20rem,1fr)_minmax(24rem,29rem)] lg:grid-rows-1">
      <div className="flex flex-col p-8 lg:justify-center"><h2 className="mb-6 font-display text-3xl font-medium text-ash">Choose who you are</h2>
        <div role="radiogroup" aria-label="Characters" className="flex flex-wrap gap-x-6 lg:block">{CHARACTERS.map((x) => <button key={x.id} role="radio" aria-checked={x.id === id} onClick={() => { audio.ui('click'); setId(x.id); }} onMouseEnter={() => audio.ui('hover')} className={`block border-l-2 py-2.5 pl-4 text-left lg:w-full ${x.id === id ? 'border-brass text-bone' : 'border-bone/12 text-ash hover:border-bone/50 hover:text-bone'}`}><span className="block text-sm">{x.rank}</span><span className="font-display text-[1.65rem] font-medium leading-none">{x.name}</span></button>)}</div></div>
      <div className="h-[52vh] min-h-80 lg:h-full"><CharacterPreview character={c} /></div>
      <article key={id} className="enter flex flex-col justify-center p-8 lg:pr-14">
        <h1 className="font-display text-[3.4rem] font-semibold leading-[.92]">{c.name}</h1>
        <p className="mt-2 text-lg text-brass">{c.rank}, {c.role}, age {c.age}</p>
        <p className="mt-5 leading-relaxed">{c.biography}</p>
        <p className="mt-3 leading-relaxed text-ash">{c.campaign}</p>
        <dl className="mt-6 space-y-2">{ATTR.map(([k, l]) => <div key={k} className="grid grid-cols-[7rem_1fr_1.5rem] items-center gap-3"><dt className="text-ash">{l}</dt><dd className="flex gap-[3px]">{Array.from({ length: 10 }, (_, i) => <i key={i} className={`h-2 flex-1 ${i < c.attributes[k] ? 'bg-bone/80' : 'bg-bone/12'}`} />)}</dd><dd className="text-right font-display text-lg tabular-nums">{c.attributes[k]}</dd></div>)}</dl>
        <p className="mt-3 text-sm text-ash">{c.personality.join(', ')}. Attributes describe the character; they start to affect play in a later stage.</p>
        <div className="mt-6"><MenuButton autoFocus onClick={confirm}>{startAfterSelect ? `Deploy as ${displayName(c)}` : `Select ${displayName(c)}`}</MenuButton><MenuButton back onClick={back}>Return to menu</MenuButton></div>
      </article>
    </section>
  );
}
